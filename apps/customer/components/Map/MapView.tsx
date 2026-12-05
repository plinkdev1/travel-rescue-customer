/**
 * Native map placeholder. The web build (MapView.web.tsx) renders a real Leaflet
 * map; native maps (react-native-maps) land with the device build. Props are
 * identical so screens are platform-agnostic.
 */
import React from "react";
import { View } from "react-native";

export type MapMarker = { id: string; lat: number; lng: number };

export type MapViewProps = {
  center: { lat: number; lng: number };
  zoom?: number;
  markers: MapMarker[];
  selectedId?: string | null;
  onSelectMarker?: (id: string) => void;
  /** Called with the point that was tapped on the map itself (not on a marker). */
  onPressMap?: (point: { lat: number; lng: number }) => void;
  tint?: string;
};

export default function MapView(_props: MapViewProps) {
  return <View style={{ flex: 1, backgroundColor: "#FFF1E9" }} />;
}
