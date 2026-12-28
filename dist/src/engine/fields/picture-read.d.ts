/** The red channel of `src` at uv (0..1, y up), as the shade pass samples it. */
export declare const pictureRed: (src: TexImageSource) => (u: number, v: number) => number;
/** The red and green channels of `src` at uv (0..1, y up), as the shade pass samples them. */
export declare const pictureRG: (src: TexImageSource) => (u: number, v: number) => [number, number];
