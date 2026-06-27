// 카카오 개발자 사이트(https://developers.kakao.com)에서 발급받은
// JavaScript 키를 index.html 의 SDK src 에 넣어주세요.
// (도메인 등록도 필요합니다.)

function initMap() {
  const container = document.getElementById("map");

  // 서울시청 좌표를 기본 중심으로 사용
  const options = {
    center: new kakao.maps.LatLng(37.566826, 126.9786567),
    level: 3,
  };

  const map = new kakao.maps.Map(container, options);

  // 중심에 마커 표시
  const marker = new kakao.maps.Marker({
    position: map.getCenter(),
  });
  marker.setMap(map);

  // 줌 컨트롤 추가
  const zoomControl = new kakao.maps.ZoomControl();
  map.addControl(zoomControl, kakao.maps.ControlPosition.RIGHT);
}

if (window.kakao && window.kakao.maps) {
  kakao.maps.load(initMap);
} else {
  document.getElementById("map-error").hidden = false;
}
