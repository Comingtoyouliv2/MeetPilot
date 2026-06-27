/* eslint-disable @typescript-eslint/no-explicit-any */
// Minimal ambient typing for the Kakao Maps JavaScript SDK.
// The SDK is loaded at runtime via a <script> tag, so we only need
// enough typing to use it safely from KakaoMap.tsx.

declare global {
  interface Window {
    kakao: typeof kakao;
  }

  namespace kakao.maps {
    function load(callback: () => void): void;

    class LatLng {
      constructor(lat: number, lng: number);
      getLat(): number;
      getLng(): number;
    }

    class LatLngBounds {
      constructor();
      extend(latlng: LatLng): void;
      isEmpty(): boolean;
    }

    class Map {
      constructor(container: HTMLElement, options: { center: LatLng; level?: number });
      setCenter(latlng: LatLng): void;
      setLevel(level: number): void;
      setBounds(bounds: LatLngBounds): void;
      relayout(): void;
      addControl(control: any, position: any): void;
    }

    class Marker {
      constructor(options: { position: LatLng; map?: Map; title?: string; image?: MarkerImage; zIndex?: number });
      setMap(map: Map | null): void;
      setImage(image: MarkerImage): void;
      setPosition(latlng: LatLng): void;
      getPosition(): LatLng;
    }

    class MarkerImage {
      constructor(src: string, size: Size, options?: { offset?: Point });
    }

    class Size {
      constructor(width: number, height: number);
    }

    class Point {
      constructor(x: number, y: number);
    }

    class InfoWindow {
      constructor(options: { content: string; removable?: boolean; zIndex?: number });
      open(map: Map, marker?: Marker): void;
      close(): void;
    }

    class Polyline {
      constructor(options: {
        path: LatLng[];
        strokeWeight?: number;
        strokeColor?: string;
        strokeOpacity?: number;
        strokeStyle?: string;
      });
      setMap(map: Map | null): void;
    }

    class CustomOverlay {
      constructor(options: {
        position: LatLng;
        content: string | HTMLElement;
        xAnchor?: number;
        yAnchor?: number;
        zIndex?: number;
      });
      setMap(map: Map | null): void;
      setPosition(latlng: LatLng): void;
    }

    class ZoomControl {
      constructor();
    }

    const ControlPosition: {
      TOP: any;
      TOPLEFT: any;
      TOPRIGHT: any;
      RIGHT: any;
      BOTTOMRIGHT: any;
      BOTTOM: any;
      LEFT: any;
    };

    namespace event {
      function addListener(target: any, type: string, handler: (...args: any[]) => void): void;
    }
  }
}

export {};
