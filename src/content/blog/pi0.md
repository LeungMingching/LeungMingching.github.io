---
title: Pi 0
description: π0 是 Physical Intelligence 发布的通用机器人操作基础模型(VLA)——PaliGemma 骨干 + Action Expert,用 Flow Matching 生成连续动作块。
cover: /images/pi0/pi0-architecture-flow.svg
pubDate: 2026-09-16
tags: [embodied-ai, imitation-learning]
lang: zh
---

> **TL;DR**
> π0 是 Physical Intelligence 于 2024.10 发布的通用机器人操作基础模型(VLA)。PaliGemma(3B)骨干 + 约 300M 从头初始化的 **Action Expert**,用 **Flow Matching** 生成连续动作块(H=50,最高 50Hz)。预训练覆盖 7 种机器人构型、68 任务、约 10,000 小时自采数据 + OXE(700k steps),可完成叠衣物、清理桌面等 5~20 分钟长时程灵巧操作。

Related: Action Chunk Transformer · Diffusion Policy · Flow Matching · Open X-Embodiment · 具身智能演进 · SmolVLA

> **基本信息**
> - 论文:*π0: A Vision-Language-Action Flow Model for General Robot Control*(arXiv: [2410.24164](https://arxiv.org/abs/2410.24164),2024-10),Physical Intelligence
> - 代码:[openpi](https://github.com/Physical-Intelligence/openpi)(JAX 训练/推理 + PyTorch port,支持 LoRA 微调)
> - 后续:π0-FAST、Pi 0.5(§8)

## 1. 背景与动机

- 既有 VLA 两条路线的问题:
	- **离散动作 token + 自回归**(RT-2 / OpenVLA):离散 token 表达不了高频连续控制,无 action chunking → 灵巧操作不足
	- **从头训练的小策略**(ACT / Diffusion Policy / Action Chunk Transformer):数据通常 <10h,无 VLM 先验 → 泛化与语言跟随差
- π0 主张:架构不过度创新,靠**简单通用架构 + 大规模跨本体数据 + VLM 先验 + pre/post-training 配方**
- 三大挑战:scale、架构(兼容多源数据且表达精细行为)、训练配方(数据策划最关键)
- 设计目标:cross-embodiment、高频灵巧控制、语言跟随、可微调学新技能

## 2. 模型架构设计

论文官方总览图(Fig. 3):

![π0 总体架构](/images/pi0/pi0-fig3-architecture.png)

实现级自绘图:数据流走读见 §2.3、attention mask 见 §2.4、flow matching 见 §2.5

### 2.1 总体结构:VLM backbone + Action Expert

| 组件 | 参数量 | 初始化 | 说明 |
|---|---|---|---|
| VLM 骨干(PaliGemma) | ~3B | PaliGemma 预训练权重 | SigLIP ViT 视觉编码器 + Gemma 2B 语言模型 |
| Action Expert | ~300M | **从头初始化** | 处理 state / noisy action token,生成连续动作 |
| 合计 | **3.3B** | | |

- Gemma 2B:`width=2048, depth=18, mlp_dim=16384, num_heads=8, num_kv_heads=1 (MQA), head_dim=256`(论文附录 B 误写 `num heads=18`——18 是 depth,openpi 代码核实为 8:8×256=2048)
- Action Expert:`width=1024, mlp_dim=4096`(~311M,openpi 中 `gemma_300m`);缩小是为**加速推理**——flow matching 每步都前向 expert
- 选 PaliGemma:尺寸小利于实时控制;框架兼容任意预训练 VLM

### 2.2 双专家(MoE 式)设计

- 源自 **Transfusion**:单 transformer 多目标训练——离散 token 用 cross-entropy,连续 token 用 flow matching。π0 改进:**机器人专属 token(state、action)单独一套权重**
- 类比 Mixture of Experts:图像/语言 token → VLM 骨干,$[q_t, A_t]$ → action expert;**两套权重只在 self-attention 层交互**(等效 cross-attention,无显式 cross-attn 模块)

> **两 expert width 不同(2048 vs 1024)为何能共享注意力?**
> 注意力只要求 **Q/K/V 落在共享头空间**(两者均 `head_dim=256, num_heads=8, num_kv_heads=1`,openpi 有显式断言)。各 expert 用**自己的**投影矩阵投到公共头空间 → q/k/v 沿序列维 concat → 统一 attention → 各自投回自家 width。**兼容约束在头空间,不在残差流宽度**——expert 得以缩到 1024(宽度减半 + mlp 16384→4096,参数/计算约降 4×;延迟收益见 §2.7)。

#### 投影矩阵尺寸速查

规则:**输入维度 = token 来源残差流的宽度(私有);输出维度 = 公共头空间(共享);$W_o$ 反之**。

| 投影 | VLM expert | Action expert | 尺寸由谁定 |
|---|---|---|---|
| `W_q` | 2048 → 2048 | 1024 → 2048 | 输入=自家 width;输出=8 heads×256 |
| `W_k`/`W_v` | 2048 → 256 | 1024 → 256 | 输出=1×256(multi-query) |
| `W_o` | 2048 → 2048 | 2048 → 1024 | 输入=公共头空间;输出=自家 width |

- mask 使信息流 obs→动作单向;梯度沿同通路回流 VLM(微调能更新视觉表征的原因)
- multi-query(1 组 KV)使 obs 前缀 KV 缓存缩小 8×,10-step denoising loop 反复读缓存收益大

### 2.3 端到端前向:tensor 形状走读

架构数据流图(参考知乎 @Cliff 的 openpi 实现级图重绘):**一次前向(一个 denoising step)**,自上而下:

![π0 数据流](/images/pi0/pi0-architecture-flow.svg)

**Legend**(取值为参考图示例):

| 符号 | 含义 | 取值 |
|---|---|---|
| B | Batch Size | 32 |
| N_pre | VLM prefix length = 3N_img + N_txt | 816 |
| N_exp | expert-stream length = 1 + H(state + action chunk) | 51 |
| N_img | tokens per image(224² 输入,patch 14 → 16×16 grid) | 256 |
| N_txt | text tokens(tokenizer cap) | 48 |
| H | action chunk 长度 | 50 |
| D | VLM width(SigLIP features 1152 → linear projection) | 2048 |
| D_e | Action Expert width | 1024 |
| D_ff / D_ff_e | FFN hidden dim(VLM / Expert) | 16384 / 4096 |
| D_act | unified state/action dim(zero-padded) | 32 |

具体形状走读(B=32):

| 阶段 | 形状 | 说明 |
|---|---|---|
| 3 camera images | 32×224×224×3 | <3 路 mask 缺失槽位(§3.3) |
| SigLIP + projection | 32×256×2048 each | 224²、patch 14 → 16×16 patches;27 层;1152→2048 linear projection |
| text | 32×48×2048 | tokenizer 上限 N_txt,embedding lookup |
| prefix concat(VLM stream) | 32×816×2048 | 与 expert 流并行前向 |
| state embedding | 32×1×1024 | zero-pad 到 D_act,MLP 投到 D_e |
| action embedding | 32×50×1024 | zero-pad 到 D_act + φ(τ) 注入(§2.4 公式) |
| concat(expert stream) | 32×51×1024 | KV 缓存策略见 §2.5 |
| dual-stream transformer ×18 | — | 共享注意力细节见 §2.2 |
| 输出 | 动作位置 → 32×50×32 | 只取 expert 流 action 位置,norm + 输出投影得 $v_\theta$ → 10 步去噪循环(§2.5);**VLM 流无输出头**,仅逐层作 K/V 上下文(梯度回流见 §2.2) |

> **与参考图的两处出入**
> - **LoRA** 标注对应 openpi 微调变体:`gemma_2b_lora` 在 attn/ffn 挂 r=16,`gemma_300m_lora` 为 r=32;预训练与全参微调无 LoRA
> - expert 流引出的 **state output** 头:openpi 代码中不存在(推理只取 action token 输出),不视为正式设计

### 2.4 输入 / 输出与 Attention Mask

- 观测 $o_t = [I^1_t, \dots, I^n_t, \ell_t, q_t]$:2~3 路 RGB、语言指令、本体状态(关节角向量)
- 输出:action chunk $A_t = [a_t, \dots, a_{t+H-1}]$,**H = 50**
- state $q_t$:linear projection 进 embedding 空间
- Noisy action embedding(编码 flow timestep τ):

  $$
  W_3 \cdot \text{swish}\big(W_2 \cdot \text{concat}(W_1 \cdot a^\tau_{t'},\ \phi(\tau))\big)
  $$

  $\phi$: sinusoidal positional encoding。只取 H 个 action 位置的输出 → linear projection → $v_\theta$
- **Blockwise causal attention,3 块**:拼接序列 867 token(816+1+50)按块编号,K 块号 ≤ Q 块号可见、块内全双向(等价 867×867 的 0/−∞ 矩阵加到 logits,每层每头共用):
	1. `[image, language]`:bidirectional
	2. $[q_t]$:单独成块,不随 denoising step 变化
	3. `[noisy actions]`:fully bidirectional,可见全部输入

![π0 attention mask](/images/pi0/pi0-attention-mask.svg)

从 query 侧归纳(P = prefix 图像+语言,S = state,A = actions):

| 设计 | 目的 |
|---|---|
| **P -> P** | 保持 VLM prefix 独立,机器人 suffix 不污染视觉语言表示;prefix 表示跨去噪步不变 → KV 可复用(§2.5) |
| **S -> P, S** | state representation 处于视觉/语言上下文中 |
| **A -> P, S, A** | action prediction 综合视觉、语言、机器人状态,并联合处理整个 action chunk |

- **为什么恰好三块**:P 内双向 → 匹配 VLM 预训练分布(prefix-LM 式);A 内双向 → flow matching 整段去噪、chunk 内无因果序;P 的隔离 → §2.2 "等效 cross-attention" 的来源(openpi 两段式实现与之等价,§2.5)
- 反证:全双向 → 分布偏移 + prefix KV 失效;纯 token 级 causal → action 看不到 chunk 内后续动作,整段去噪不成立

### 2.5 Flow Matching:训练与推理

训练(一次前向 + MSE)与推理(Euler 10 步循环)两条数据流(约定:论文 τ=0 噪声 → τ=1 数据):

![π0 flow matching](/images/pi0/pi0-flow-matching.svg)

- 目标:建模 $p(A_t \mid o_t)$(同一观测下动作多模态 → 生成式 policy)
- 手段:学 vector field $v_\theta(A^\tau, o_t, \tau)$,分布 = 噪声→数据的 ODE 解,积分即采样
- 对照:L2 回归 $E[A_t \mid o_t]$ 塌到均值;FM 保留多模态,10 步积分即完成采样
- 概率路径(linear-Gaussian):

  $$
  q(A^\tau_t \mid A_t) = \mathcal{N}(\tau A_t,\ (1-\tau) I)
  $$

- 训练(条件 flow matching 损失):

  $$
  L^\tau(\theta) = \mathbb{E}_{p(A_t|o_t),\,q(A^\tau_t|A_t)} \left\| v_\theta(A^\tau_t, o_t) - u(A^\tau_t \mid A_t) \right\|^2
  $$

  采样 $\epsilon \sim \mathcal{N}(0, I)$,$A^\tau_t = \tau A_t + (1-\tau)\epsilon$,回归目标 $u = A_t - \epsilon$(τ=0 纯噪声,τ=1 数据)
- 推理:$A^0_t \sim \mathcal{N}(0, I)$,**forward Euler integration 10 步**(δ=0.1):

  $$
  A^{\tau+\delta}_t = A^\tau_t + \delta\, v_\theta(A^\tau_t, o_t)
  $$

- 加速:仅缓存 prefix(图像+语言)KV;每步重算 suffix(state+action,51 token)。openpi 约定与论文**相反**(t=1 噪声 / t=0 数据),采样 `t = 0.999·Beta(1.5,1) + 0.001` ⇔ 论文 τ ≤ s=0.999

> **τ 采样分布(与图像合成的差异)**
> 原始 flow matching 均匀采样 τ;SD3 用 logit-normal 强调中间 τ。π0 的设定:**动作预测不同于图像合成**——$E[A_t|o_t]$ 本身就是难题($o_t$ 信息量远大于文本条件),故用**强调低 τ(高噪声)的 shifted Beta 分布**:
>
> $$
> p(\tau) = \text{Beta}\left(\tfrac{s-\tau}{s};\ 1.5,\ 1\right), \quad s = 0.999
> $$
>
> 不采样 τ > s(积分步长 δ > 1−s 即用不到)。分布单调递减、在 s 处截断(论文 Fig. 14):

![τ 采样分布](/images/pi0/pi0-fig14-tau-sampling.png)

### 2.6 π0-small(非 VLM 对照)

470M,消融 VLM 预训练的价值。差异:

- 语言用 DistilBERT 编码(无 LM 骨干)
- action expert 以 **cross-attention**(encoder-decoder 式)读观测,非 MoE 式共享 self-attention
- 图像编码器 R26-S-32 ResNet-ViT 混合体,各相机不共享权重
- 骨干无互联网预训练;action expert 为 **DiT**,τ 经 AdaLN-Zero 注入

相同:观测格式、H=50、10 步 flow matching。

### 2.7 推理延迟(RTX 4090 实测,3 路相机)

| 阶段 | 耗时 |
|---|---|
| 图像编码器 | 14 ms |
| 观测前向(KV 缓存一次) | 32 ms |
| 10 步 flow 去噪(每步仅重算 suffix 51 token) | 27 ms |
| **板上总计** | **73 ms** |
| 板下部署(+Wi-Fi 13 ms) | 86 ms |

## 3. 数据集构成

### 3.1 规模与来源

- 预训练混合 = **自采 ~90.9% + 开源 9.1%**(按 timestep 计,一条 $(o_t, A_t)$ 为一个样本)
	- 自采:**903M timesteps**(单臂 106M + 双臂 797M),7 构型、68 任务、约 **10,000 小时**
	- 开源:OXE **Magic Soup** 子集(OXE / BridgeData v2 / DROID,22 种机器人),低频控制(2~10Hz)但覆盖广
- 任务定义宽(如 bussing 涵盖全部碗碟杯具组合)→ 68 任务背后的行为多样性远超任务数
- 语言标注:任务名 + 片段级(segment)标注(约 2 秒/段)
- 数据配比(论文 Fig. 4,左=原始 steps,右=$n^{0.43}$ 加权):

![数据配比](/images/pi0/pi0-fig4-data-mixture.png)

  原始 steps:Bi-ARX **51%**(最难任务过采样)、Bi-AgileX / UR5e / Bi-Trossen 各 ~10%;加权后:Bi-ARX 34.2%、Bi-AgileX 16.3%、UR5e / Bi-Trossen 各 ~13.7%、OXE 9.1%、Franka ~0.2%

> **常见误解澄清**
> π0 的互联网知识**全部来自 PaliGemma 初始化继承**;论文未做互联网图文 co-training(那是 Pi 0.5 的做法),预训练混合只有机器人数据。

### 3.2 七种机器人构型

| 构型 | 相机 | config 维度 | 动作维度 | 特点 |
|---|---|---|---|---|
| UR5e | 2(腕 + 肩上) | 7 | 7 | 平行夹爪,20Hz |
| Bimanual UR5e | 3 | 14 | 14 | |
| Franka | 2 | 8 | 8 | 20Hz |
| Bimanual Trossen | 3(2 腕 + 1 基座) | 14 | 14 | ALOHA 式 2×ViperX(6-DoF) |
| Bimanual ARX / AgileX | 3 | 14 | 14 | 两平台运动学相近,合并为一类 |
| Mobile Trossen / ARX | 3 | 14 | 16 | Mobile ALOHA 式,非全向底座 +2 维 |
| Mobile Fibocom | 3 | 14 | 17 | 全向底座 +3 维(平移 2 + 朝向 1) |

### 3.3 跨本体统一表示

- 动作空间统一到最大维度机器人(**18 维**),低维机器人 **zero-pad**;<3 路相机 **mask** 缺失图像槽位
- 数据不均衡:按 (task, robot) 样本数 $n$ 以 $n^{0.43}$ **降权**(过采样组合被压制,如叠衣物)

## 4. 训练策略

### 4.1 Pre-training / Post-training 分离(对标 LLM 配方)

| 阶段 | 数据 | 目标 |
|---|---|---|
| 预训练 | 覆盖广、行为多样(含低质量、纠错恢复行为) | 广泛能力 + 泛化 |
| 后训练 | 高质量、策略一致流畅、数量少(简单 ~5h,复杂 100h+) | 下游任务灵巧流畅 |

> **为什么缺一不可**
> 只用高质量数据 → 没见过失误,**不会恢复**;只用低质量数据 → 动作不够高效稳健。结合:按高质量风格执行,保留预训练的恢复 repertoire。

### 4.2 预训练细节

- 初始化 PaliGemma;损失 = action expert 上的 flow matching(无额外 LM loss;数据构成见 §3.1)
- 主模型 **700k steps**(baseline 公平对比的 compute-parity 版 160k steps)
- optimizer / batch size 论文未披露,见 openpi 代码

### 4.3 后训练与高层策略

- 后训练 = 小规模任务数据微调(openpi 支持重置 action expert、LoRA 等)
- 高层 VLM 策略(SayCan 式):VLM 分解子任务指令,π0 执行 → 用于部分复杂任务实验(-HL 条件)

## 5. 评价指标与实验

### 5.1 评价方法

- **Normalized score**:每任务 10 次 rollout 取平均;满分 1.0,按进度给部分分(rubric 逐任务设计,如叠衣物拆 4 步)
- "rubric 部分分 + 10 trials" 是长时程任务评价的实用模板(区别于 0/1 成功率)

### 5.2 四组实验

**① Out-of-box**(纯预训练 + 语言提示)
- 任务:shirt folding、bussing easy/hard、grocery bagging、toast
- baseline:OpenVLA(7B,同混合重训 / 仅 UR5e 数据)、Octo(93M)、π0-small
- 结果:**π0 全面最优**;160k parity 版仍胜所有 baseline
- 结论:flow matching + 大容量 VLM + VLM 预训练三者都重要

**② 语言跟随**(微调后)
- 条件:`-flat`(仅总指令)/ `-human`(人类给子指令)/ `-HL`(VLM 自动子指令)
- 结果:π0 显著优于 π0-small;`-human` > `-HL` > `-flat`;π0-small 加高层策略不涨点 → VLM 预训练直接兑换语言跟随能力

**③ 微调学新任务**(1 / 5 / 10h 数据,按与预训练差异分层)
- 任务:easy(stack bowls、towel folding)/ 中(Tupperware,新元素微波炉)/ hard(全新动作+物体)
- baseline:OpenVLA / Octo(公开 checkpoint 微调)、ACT / Diffusion Policy(从头训)
- 结果:π0 总体最优;**1h 数据即显著强于 baseline**,5h 才在 Tupperware 上打平;预训练对相似任务帮助最大约 **2×**;scratch 版常也不错 → 架构与预训练各有贡献

**④ 复杂多阶段任务**(5~20 分钟,预训练+微调配方)
- 任务:laundry folding、mobile laundry / dryer unloading、table bussing(大量**未见物体**)、box building(需重试)、packing eggs
- 对照:完整配方 vs out-of-box vs scratch;ACT / DP 等根本做不了
- 结果:完整配方全面最优,所有任务 >50%;**越难预训练提升越大**;号称文献中**最长的灵巧任务**

### 5.3 关键数字速查

- 预训练:~10,000h 自采 + OXE Magic Soup(9.1%),700k steps,7 构型 68 任务
- 模型:3.3B = 3B VLM + 300M expert;H=50;10 步 denoising;推理 73ms(4090)
- 微调:1h / 5h / 10h 数据轴;复杂任务 100h+;rubric 满分 3~12 分

## 6. 推理与部署

- chunk 执行:**开环执行整段**(temporal ensembling 反而变差,弃用)
- 重推理节奏:50Hz 每 0.5s(25/50 步后)、20Hz 每 0.8s(16 步后)——约 50% chunk 重叠,不做聚合
- 移动机器人板下推理(Wi-Fi,+13ms)
- openpi:JAX 实现(4090 实时推理),client-server 模式

## 7. 局限与个人思考

### 论文自述局限

- **数据构成无方法论**:"能用上的都用上",加什么数据、如何加权仍开放
- **不可预测性**:无法预判哪些任务可靠、达标需要多少数据
- **正迁移存疑**:多样性数据的正迁移未弄清;推广到自动驾驶、导航、腿足留待未来

### 开放问题(个人思考)

- **端侧部署**:当前形态 = 本体挂 RTX 4090(73ms);真·端侧(Jetson 级)需 distillation / quantization。VLM 与 expert 解耦是天然蒸馏边界(expert 为唯一热路径)。下限问题:VLM 可压缩到多小、牺牲什么——SmolVLA(450M)消融提示下限低于直觉
- **域迁移(家居 → 工业)**:实验③隐含定量关系:预训练收益 ∝ 微调任务与预训练分布相似度(相似 ~2×,全新任务收益有限)→ 工业场景 far OOD,收益存疑。三重差距:动力学(液压延迟 / 大惯量)、任务语义(无现成 language instruction)、评价真空(无 LIBERO 等价物)。验证路径 = 最小 quality-probe 实验(小模型 + 少量自采数据)
- **开环执行与反馈模态**:实时性已解决(73ms ≪ 0.5s 重规划窗口);缺口在窗口内部——chunk 内纯开环,扰动需等下个窗口纠正;反馈仅 proprio,无 F/T / 触觉(接触密集任务的关键模态缺失);temporal ensembling 弃用后 chunk 拼接无管理机制(后续 async inference / RTC 均针对此)
- **评价体系**:rubric 逐任务自定义 + 10 trials;无统一 benchmark,难复现、难横向对比
- **语言接地深度**:HL 高层策略为外挂;互联网知识仅来自 PaliGemma 初始化、未 co-training → 语义能力上限由初始化权重封顶

## 8. 延伸阅读与相关工作

- **π0-FAST**:FAST tokenizer 离散化动作 → 自回归,收敛快约 5×,inherit VLM scaling
- **Pi 0.5**:分层(高层 subtask 预测 + 底层动作,think-then-act 同模型两段推理)+ FAST 离散预训练 + 网络多模态数据 co-training → 新家庭开放世界泛化
- **SmolVLA**:450M 轻量 VLA,同款"VLM + flow matching expert"配方的端侧化,显式隔层 cross-attention + 异步推理
- 技术基础:Flow Matching(Lipman et al.)、Transfusion、PaliGemma、Action Chunk Transformer、Diffusion Policy
- 对照系:RT-2 / OpenVLA(离散自回归 VLA)、Octo、ALOHA / Mobile ALOHA

## References

- 论文:π0: A Vision-Language-Action Flow Model for General Robot Control — https://arxiv.org/abs/2410.24164
- openpi(官方开源):https://github.com/Physical-Intelligence/openpi
- 项目页:https://www.physicalintelligence.company/blog/pi0
- 源码核对(2026-09-21,main):`src/openpi/models/{pi0,pi0_config,gemma,siglip}.py`
