import type { RouteInfo } from "@/types/transport";

interface RouteInfoProps {
  route?: RouteInfo | null;
  /** 도착지(선택 식당) 이름 */
  destinationName?: string;
  isLoading?: boolean;
  /** 실제 경로 API 대신 추정치를 사용한 경우 표시 */
  isEstimate?: boolean;
}

const MODE_LABEL: Record<RouteInfo["mode"], string> = {
  car: "자동차",
  transit: "대중교통",
  walk: "도보",
};

const MODE_ICON: Record<RouteInfo["mode"], string> = {
  car: "🚗",
  transit: "🚌",
  walk: "🚶",
};

const muted = "#9aa0a6";

export function RouteInfoPanel({
  route,
  destinationName,
  isLoading,
  isEstimate,
}: RouteInfoProps) {
  if (isLoading) {
    return (
      <div style={{ padding: "0.75rem 1rem", fontSize: "0.875rem", color: muted }}>
        경로 계산 중...
      </div>
    );
  }

  if (!route) {
    return (
      <div style={{ padding: "0.75rem 1rem", fontSize: "0.875rem", color: muted }}>
        식당을 선택하면 출발지에서의 경로가 표시됩니다
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "1rem",
        padding: "0.75rem 1rem",
        background: "#1a1d24",
        borderTop: "1px solid #2a2d35",
        fontSize: "0.875rem",
        flexWrap: "wrap",
      }}
    >
      <span style={{ fontSize: "1.25rem" }} aria-hidden>
        {MODE_ICON[route.mode]}
      </span>
      {destinationName && (
        <span style={{ fontWeight: 600, color: "#e8eaed" }}>{destinationName}</span>
      )}
      <span style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
        <span style={{ color: muted }}>소요</span>
        <strong style={{ color: "#4f8cff" }}>약 {route.durationMinutes}분</strong>
      </span>
      <span style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
        <span style={{ color: muted }}>거리</span>
        <strong style={{ color: "#e8eaed" }}>
          {(route.distanceMeters / 1000).toFixed(1)}km
        </strong>
      </span>
      <span style={{ color: muted }}>{MODE_LABEL[route.mode]}</span>
      {isEstimate && (
        <span style={{ marginLeft: "auto", fontSize: "0.75rem", color: "#c2974b" }}>
          추정치
        </span>
      )}
    </div>
  );
}
