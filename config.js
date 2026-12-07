/* カーナビ画面の設定。ここだけ書き換えれば使えます。 */
window.NAV_CONFIG = {
  // Mapbox のアクセストークン（pk. で始まるもの）。空のままだと地図は出ません。
  mapboxToken: "pk.eyJ1Ijoid2luZ2FtZTU0NiIsImEiOiJjbXhkMWlkdWUxbjI0MzBvZ3kzNGgzYXRnIn0.6uoiMcFEb8UhOdTjSp9t_A",

  // 地図のスタイル（昼・夜）。日没後は自動で夜用に切り替わります。
  styleDay: "mapbox/navigation-day-v1",
  styleNight: "mapbox/navigation-night-v1",

  // よく行く場所。目的地の検索画面にボタンで並びます。
  favorites: [
    // { name: "自宅", lat: 33.5363, lon: 130.4787 },
  ],

  // 右側の施設一覧
  poiCount: 9,          // 表示する件数（9件まで）
  aheadAngle: 50,       // 進行方向の左右何度までを「この先」とみなすか
  aheadMaxKm: 80,       // 何km先まで探すか

  // 施設データを取る範囲（南, 西, 北, 東）。初期値は九州。
  poiBBox: [30.9, 129.4, 34.3, 132.1],

  voice: true,          // 音声案内（画面のボタンでも切り替え可）
  carAnchorY: 0.72,     // 自車の位置（地図の上から何割の所に置くか）
  useCompass: true,     // 停車中はiPadの方位センサーで向きを合わせる

  // シミュレーション（?sim=1）の出発地点と速度
  simStart: { lat: 33.5363, lon: 130.4787 },
  simSpeedKmh: 45
};
