import { Canvas, Picture, createPicture } from "@shopify/react-native-skia";
import {
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { drawNetworkBonds, type EdgeBond, type GraphView } from "./networkBonds";

interface Props {
  width: number;
  height: number;
  edges: EdgeBond[];
  view: GraphView;
}

/**
 * The Network graph's bonds, drawn under the SVG layer that owns the nodes,
 * labels and taps. Only mounted while the Network tab is open, so it only
 * animates then; Reduce Motion gets a still frame.
 */
export default function NetworkBondLayer({ width, height, edges, view }: Props) {
  const reduceMotion = useReducedMotion();
  const t = useSharedValue(2000);

  useFrameCallback((frame) => {
    t.value = 2000 + frame.timeSinceFirstFrame;
  }, !reduceMotion);

  const picture = useDerivedValue(() =>
    createPicture((canvas) => drawNetworkBonds(canvas, t.value, edges, view), { width, height })
  );

  return (
    <Canvas style={{ position: "absolute", top: 0, left: 0, width, height }} pointerEvents="none">
      <Picture picture={picture} />
    </Canvas>
  );
}
