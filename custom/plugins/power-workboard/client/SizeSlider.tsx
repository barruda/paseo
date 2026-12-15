import React, { useState } from "react";
import { View } from "react-native";

export function SizeSlider({
  value,
  onChange,
  color,
  trackColor,
  label,
}: {
  value: number;
  onChange(value: number): void;
  color: string;
  trackColor: string;
  label: string;
}) {
  const [width, setWidth] = useState(120);
  const update = (x: number) =>
    onChange(Math.max(3, Math.min(20, Math.round(3 + (x / width) * 17))));
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 3, max: 20, now: value }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) =>
        onChange(
          Math.max(
            3,
            Math.min(
              20,
              value + (e.nativeEvent.actionName === "increment" ? 1 : -1),
            ),
          ),
        )
      }
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => update(e.nativeEvent.locationX)}
      onResponderMove={(e) => update(e.nativeEvent.locationX)}
      style={{ width: 120, height: 28, justifyContent: "center" }}
    >
      <View
        pointerEvents="none"
        style={{ height: 4, backgroundColor: trackColor, borderRadius: 2 }}
      />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: `${((value - 3) / 17) * 100}%`,
          marginLeft: -7,
          width: 14,
          height: 14,
          borderRadius: 7,
          backgroundColor: color,
        }}
      />
    </View>
  );
}
