import { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { haptic } from "../../haptics";
import BondCanvas from "../bond/BondCanvas";
import { CONTACT_MS, hexToRgb, type BondPerson } from "../bond/bondScene";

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

/**
 * The moment two people connect: their electron clouds condense, drift
 * together and hybridize into a bond. A rescan starts already bonded.
 */
export default function ConnectionAnimation({ me, them, alreadyConnected }: Props) {
  const mode = alreadyConnected ? "again" : "new";
  const people = useMemo(() => {
    const toBond = (p: Person): BondPerson => ({ rgb: hexToRgb(p.color), shape: p.shape, initial: p.initial });
    return { me: toBond(me), them: toBond(them) };
  }, [me.color, me.shape, me.initial, them.color, them.shape, them.initial]);

  // The haptic lands as the bond forms.
  useEffect(() => {
    const t = setTimeout(() => haptic(alreadyConnected ? "light" : "success"), CONTACT_MS[mode]);
    return () => clearTimeout(t);
  }, []);

  return (
    <View
      style={styles.stage}
      accessible
      accessibilityLabel={alreadyConnected ? "Already connected" : "Connected"}
    >
      <BondCanvas me={people.me} them={people.them} mode={mode} />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, alignSelf: "stretch" },
});
