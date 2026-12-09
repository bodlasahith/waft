import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import { AvatarNode } from "../AvatarNode";
import { haptic } from "../../haptics";

interface Person {
  color: string;
  shape?: string;
  initial: string;
}

interface Props {
  me: Person;
  them: Person;
  alreadyConnected?: boolean;
}

const SIZE = 76; // avatar box
const REST = 30; // each avatar's resting offset from center; the two overlap slightly
const START = 130; // where they fly in from
const CONTACT_MS = 380; // when the avatars meet: haptic, flash, ripples
const RIPPLES = 3;

/**
 * The moment two people connect: their avatars glide together and, on
 * contact, a glow flashes and rings ripple outward (in the spirit of
 * NameDrop). A rescan of an existing connection gets a single quiet pulse.
 */
export default function ConnectionAnimation({ me, them, alreadyConnected }: Props) {
  const reduceMotion = useReducedMotion();
  const fresh = !alreadyConnected && !reduceMotion;

  const approach = useSharedValue(reduceMotion ? 1 : 0);
  const bump = useSharedValue(1);
  const flash = useSharedValue(0);
  const badge = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    // The haptic lands on contact; a JS timer is plenty precise for that.
    const t = setTimeout(
      () => haptic(alreadyConnected ? "light" : "success"),
      reduceMotion ? 0 : CONTACT_MS
    );
    if (reduceMotion) return () => clearTimeout(t);

    approach.value = withTiming(1, { duration: CONTACT_MS, easing: Easing.out(Easing.cubic) });
    bump.value = withDelay(
      CONTACT_MS,
      withSequence(
        withTiming(1.08, { duration: 120 }),
        withSpring(1, { damping: 10, stiffness: 220 })
      )
    );
    if (fresh) {
      flash.value = withDelay(
        CONTACT_MS,
        withSequence(withTiming(1, { duration: 140 }), withTiming(0.35, { duration: 700 }))
      );
    }
    badge.value = withDelay(CONTACT_MS + 160, withSpring(1, { damping: 11, stiffness: 200 }));
    return () => clearTimeout(t);
  }, []);

  const left = useAnimatedStyle(() => ({
    opacity: Math.min(1, approach.value * 2),
    transform: [
      { translateX: -REST - (START - REST) * (1 - approach.value) },
      { scale: bump.value * (0.7 + 0.3 * approach.value) },
    ],
  }));
  const right = useAnimatedStyle(() => ({
    opacity: Math.min(1, approach.value * 2),
    transform: [
      { translateX: REST + (START - REST) * (1 - approach.value) },
      { scale: bump.value * (0.7 + 0.3 * approach.value) },
    ],
  }));
  const glow = useAnimatedStyle(() => ({
    opacity: flash.value,
    transform: [{ scale: 0.6 + 0.6 * flash.value }],
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: badge.value,
    transform: [{ scale: badge.value }],
  }));

  return (
    <View
      style={styles.stage}
      pointerEvents="none"
      accessible
      accessibilityLabel={alreadyConnected ? "Already connected" : "Connected"}
    >
      {fresh && (
        <Animated.View style={[styles.glow, glow]}>
          <Svg width={260} height={260}>
            <Defs>
              <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={them.color} stopOpacity={0.55} />
                <Stop offset="0.45" stopColor={me.color} stopOpacity={0.22} />
                <Stop offset="1" stopColor={them.color} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={130} cy={130} r={130} fill="url(#glow)" />
          </Svg>
        </Animated.View>
      )}
      {!reduceMotion &&
        Array.from({ length: alreadyConnected ? 1 : RIPPLES }, (_, i) => (
          <Ripple
            key={i}
            delay={CONTACT_MS + i * 160}
            color={them.color}
            subtle={!!alreadyConnected}
          />
        ))}
      <Animated.View style={[styles.avatar, left]}>
        <Avatar person={me} />
      </Animated.View>
      <Animated.View style={[styles.avatar, right]}>
        <Avatar person={them} />
      </Animated.View>
      <Animated.View style={[styles.badge, badgeStyle]}>
        <Svg width={30} height={30}>
          <Circle cx={15} cy={15} r={15} fill={alreadyConnected ? "#2A3350" : "#4ADE80"} />
          <Path
            d="M9 15.5l4 4 8-9"
            stroke={alreadyConnected ? "#A7B3D1" : "#0B1220"}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

function Avatar({ person }: { person: Person }) {
  return (
    <Svg width={SIZE} height={SIZE}>
      {/* A dark ring keeps the two overlapping avatars distinct. */}
      <Circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2 - 1} fill="#0B1220" />
      <AvatarNode
        x={SIZE / 2}
        y={SIZE / 2}
        r={SIZE / 2 - 6}
        color={person.color}
        shape={person.shape}
        initial={person.initial}
      />
    </Svg>
  );
}

function Ripple({ delay, color, subtle }: { delay: number; color: string; subtle: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(
      delay,
      withTiming(1, { duration: subtle ? 900 : 1200, easing: Easing.out(Easing.quad) })
    );
  }, []);
  const style = useAnimatedStyle(() => ({
    opacity: t.value === 0 ? 0 : (subtle ? 0.35 : 0.6) * (1 - t.value),
    transform: [{ scale: 0.9 + (subtle ? 1.2 : 2.6) * t.value }],
  }));
  return <Animated.View style={[styles.ripple, { borderColor: color }, style]} />;
}

const styles = StyleSheet.create({
  stage: { width: 300, height: 130, alignItems: "center", justifyContent: "center" },
  glow: { position: "absolute", width: 260, height: 260 },
  ripple: {
    position: "absolute",
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 2,
  },
  avatar: { position: "absolute" },
  // Tucked into the lower-right of the pair, over the scanned person's avatar.
  badge: { position: "absolute", top: 82, left: 150 + REST + 14 },
});
