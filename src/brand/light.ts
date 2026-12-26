import dusk from "./light/dusk.webp";
import ember from "./light/ember.webp";
import iris from "./light/iris.webp";
import sand from "./light/sand.webp";
import silver from "./light/silver.webp";
import tide from "./light/tide.webp";

/** Original artwork, drawn by a shader for this project. */
export const light = { dusk, ember, iris, sand, silver, tide };
export type Light = keyof typeof light;

/** What the shader needs to draw each one again, moving. */
export const recipe: Record<Light, { seed: number; colors: string }> = {
    dusk: { seed: 3.1, colors: "14161c d94b52 f1e9ec 2f6fb4 0f1a2c c98f7c" },
    ember: { seed: 21.4, colors: "07090b 1d4650 0c0d10 f0402c 5c120d a8c4c6" },
    iris: { seed: 17.9, colors: "17132b 7a74d6 d3cff2 2a2150 e79a72 f5efea" },
    tide: { seed: 6.6, colors: "e9f1fb 5b93dc 1d3f86 a9cdf4 f6f3ee 3c6fc4" },
    sand: { seed: 9.2, colors: "f7ead6 e0a24a fff9ef b8622f 3a2418 f2c987" },
    silver: { seed: 12.7, colors: "f4f4f7 9a9ba6 ffffff 3c3d45 d8d8df 6c6d78" },
};

/** The light on the home page follows the company's clock. */
export const lightAt = (hour: number): Light => (hour < 5 ? "iris" : hour < 10 ? "sand" : hour < 17 ? "tide" : hour < 21 ? "dusk" : "iris");
