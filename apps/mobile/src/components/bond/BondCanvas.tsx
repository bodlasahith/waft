import { useMemo, useState } from "react";
import { Platform, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Canvas, Picture, createPicture, matchFont } from "@shopify/react-native-skia";
import {
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { DEFAULT_BOND, drawBond, type BondMode, type BondParams, type BondPerson } from "./bondScene";

interface Props {
  me: BondPerson;
  them: BondPerson;
  mode: BondMode;
  params?: BondParams;
}

// Far enough past contact that a reduced-motion still shows the finished bond.
const SETTLED_MS = 4000;

/** Fills its parent with the animated bond between two people. */
export default function BondCanvas({ me, them, mode, params = DEFAULT_BOND }: Props) {
  const reduceMotion = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const t = useSharedValue(reduceMotion ? SETTLED_MS : 0);

  useFrameCallback((frame) => {
    t.value = frame.timeSinceFirstFrame;
  }, !reduceMotion);

  const font = useMemo(
    () =>
      matchFont({
        fontFamily: Platform.select({ ios: "Helvetica Neue", default: "sans-serif" }),
        fontSize: 17,
        fontWeight: "700",
      }),
    []
  );

  const { width, height } = size;
  const picture = useDerivedValue(() =>
    createPicture(
      (canvas) => drawBond(canvas, t.value, { width, height, mode, params, me, them, font }),
      { width, height }
    )
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w !== width || h !== height) setSize({ width: w, height: h });
  };

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} pointerEvents="none">
      {width > 0 && (
        <Canvas style={{ width, height }}>
          <Picture picture={picture} />
        </Canvas>
      )}
    </View>
  );
}
