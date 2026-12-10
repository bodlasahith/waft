import { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import Svg from "react-native-svg";
import { colors } from "../../theme";
import { AvatarNode } from "../AvatarNode";
import { AmbientParticles } from "../qr/AmbientParticles";
import { AnimatedGradient } from "../qr/AnimatedGradient";
import { AnimatedSection } from "../qr/AnimatedSection";
import { CardGlow } from "../qr/CardGlow";
import { GlassOverlay } from "../qr/GlassOverlay";
import { GraphBackground } from "../qr/GraphBackground";
import { HolographicOverlay } from "../qr/HolographicOverlay";
import { SpecularHighlight } from "../qr/SpecularHighlight";
import { SpecularSweep } from "../qr/SpecularSweep";
import { useCardAnimation } from "../qr/useCardAnimation";
import { useCardMetrics } from "../qr/cardMetrics";
import { useCardMotion } from "../qr/useCardMotion";
import { useCardReveal } from "../qr/useCardReveal";
import { DEFAULT_BADGE, PLATFORM_BADGES, platformName, socialHref } from "../../socials";

interface Social {
  platform: string;
  handle: string;
  url?: string;
}

interface Props {
  profile: {
    id: string;
    name: string;
    avatar?: { color?: string; shape?: string } | null;
    socials: Social[];
  };
  /** Line under the name, e.g. "Connected at YC Demo Day" or "You're already connected". */
  subtitle?: string;
  icebreaker?: string;
  onDone: () => void;
  doneLabel?: string;
  /** Hold the card back until the bond animation has formed (ms). */
  delayMs?: number;
}

/**
 * The person you just connected with, in the same material as your own card
 * on My Card: drifting gradient, their graph, glass, holographic tilt and a
 * single specular sweep, with the sections easing in one after another.
 */
export default function ConnectionCard({
  profile,
  subtitle,
  icebreaker,
  onDone,
  doneLabel = "Scan next",
  delayMs = 1150,
}: Props) {
  const metrics = useCardMetrics();
  const motion = useCardMotion();
  const anim = useCardAnimation(delayMs);
  const reveal = useCardReveal(delayMs);
  const [height, setHeight] = useState(metrics.cardWidth);
  const color = profile.avatar?.color ?? "#6E7DFF";

  return (
    <Animated.View style={[styles.wrap, { width: metrics.cardWidth }, anim.cardStyle]}>
      <Animated.View
        style={[styles.card, { borderRadius: metrics.borderRadius, padding: metrics.padding }, anim.cardMaterialStyle]}
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      >
        <View style={StyleSheet.absoluteFill}>
          <AnimatedGradient />
          <AmbientParticles
            width={metrics.cardWidth}
            height={height}
            tiltX={motion.tiltX}
            tiltY={motion.tiltY}
            seed={profile.id}
          />
          <GraphBackground
            seed={profile.id}
            width={metrics.cardWidth}
            height={height}
            color={color}
            style={anim.graphStyle}
          />
          <CardGlow color={color} style={anim.glowStyle} />
          <GlassOverlay />
          <HolographicOverlay tiltX={motion.tiltX} tiltY={motion.tiltY} />
          <SpecularHighlight style={anim.specularStyle} color={color} />
        </View>
        <SpecularSweep delay={delayMs + 650} />

        <View style={styles.content}>
          <AnimatedSection progress={reveal.header}>
            <View style={styles.header}>
              <Svg width={54} height={54}>
                <AvatarNode
                  x={27}
                  y={27}
                  r={20}
                  color={color}
                  shape={profile.avatar?.shape}
                  initial={profile.name.charAt(0)}
                />
              </Svg>
              <View style={styles.headerText}>
                <Text style={[styles.name, { fontSize: metrics.nameSize }]} numberOfLines={1}>
                  {profile.name}
                </Text>
                {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
              </View>
            </View>
          </AnimatedSection>

          <AnimatedSection progress={reveal.qr}>
            {profile.socials.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.socials}
                style={styles.socialsScroll}
              >
                {profile.socials.map((s) => {
                  const badge = PLATFORM_BADGES[s.platform] ?? DEFAULT_BADGE;
                  const href = socialHref(s.platform, s.handle, s.url);
                  return (
                    <Pressable
                      key={s.platform}
                      disabled={!href}
                      onPress={() => href && Linking.openURL(href)}
                      style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                      accessibilityRole={href ? "link" : "text"}
                      accessibilityLabel={`${platformName(s.platform)}: ${s.handle}`}
                    >
                      <View style={[styles.chipBadge, { backgroundColor: badge.color }]}>
                        <Text style={[styles.chipGlyph, badge.dark && { color: "#222" }]}>
                          {badge.glyph}
                        </Text>
                      </View>
                      <Text style={styles.chipText} numberOfLines={1}>
                        {s.handle}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <Text style={styles.noSocials}>No socials shared yet.</Text>
            )}
          </AnimatedSection>

          {icebreaker ? (
            <AnimatedSection progress={reveal.description}>
              <View style={styles.icebreaker}>
                <Text style={styles.icebreakerLabel}>Conversation starter</Text>
                <Text style={styles.icebreakerText}>{icebreaker}</Text>
              </View>
            </AnimatedSection>
          ) : null}

          <AnimatedSection progress={reveal.footer}>
            <Pressable
              style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
              onPress={onDone}
            >
              <Text style={styles.primaryText}>{doneLabel}</Text>
            </Pressable>
          </AnimatedSection>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "center", marginBottom: 24 },
  card: {
    width: "100%",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.06)",
  },
  content: { position: "relative", zIndex: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 16 },
  headerText: { flex: 1, minWidth: 0 },
  name: { color: "white", fontWeight: "700" },
  subtitle: { color: "#A9B2C9", marginTop: 2 },
  socialsScroll: { marginTop: 22, flexGrow: 0 },
  socials: { gap: 8, paddingRight: 2 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 14,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.06)",
    maxWidth: 220,
  },
  chipPressed: { backgroundColor: "rgba(255,255,255,.16)" },
  chipBadge: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  chipGlyph: { color: "white", fontWeight: "700", fontSize: 12 },
  chipText: { color: "white", fontWeight: "600", flexShrink: 1 },
  noSocials: { color: "#AEB7CB", marginTop: 20 },
  icebreaker: {
    marginTop: 18,
    padding: 16,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.06)",
  },
  icebreakerLabel: {
    color: colors.accent,
    fontWeight: "700",
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  icebreakerText: { color: "white", marginTop: 8, lineHeight: 23, fontSize: 16 },
  primary: {
    marginTop: 22,
    alignItems: "center",
    backgroundColor: "#6E7DFF",
    paddingVertical: 14,
    borderRadius: 14,
  },
  primaryPressed: { opacity: 0.85 },
  primaryText: { color: "white", fontWeight: "700", fontSize: 16 },
});
