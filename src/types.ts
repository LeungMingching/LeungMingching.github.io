export type Bilingual = { en?: string; zh?: string };

export interface PhotoEntry {
  file: string;
  web: string;
  thumb: string;
  width: number;
  height: number;
  title: Bilingual;
  location: Bilingual;
  year?: number;
  trip?: Bilingual;
}
