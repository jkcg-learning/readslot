import { Composition } from "remotion";
import { ReadSlotDemo } from "./Video";

/** Fixed 60-second landscape export; source assets are local and reproducible. */
export const Root = () => (
  <Composition
    id="ReadSlotDemo"
    component={ReadSlotDemo}
    durationInFrames={1800}
    fps={30}
    width={1920}
    height={1080}
  />
);
