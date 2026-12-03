/**
 * Procedural high-resolution competition mat generators (rendered to Data URLs)
 * so every built-in template has crisp black/white line-following tracks,
 * LEGO color markers, launch zones, and fiducial ticks out-of-the-box,
 * while supporting any custom PNG/JPG/WebP drag-and-drop mat image.
 */

export function generateRoboticsForBulgariaMat(): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  // 1400 x 700 mm -> 2:1 aspect ratio at 2800 x 1400 px (2 px/mm)
  const W = 2800;
  const H = 1400;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const mm = (val: number) => val * 2; // 1 mm = 2 px
  // Note on canvas Y: top of canvas = North (Z = 700mm), bottom of canvas = South (Z = 0mm)
  const fy = (zMm: number) => H - mm(zMm);

  // Crisp white competition vinyl mat background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);

  // Subtle 100mm calibration ticks around mat perimeter
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  for (let x = 100; x < 1400; x += 100) {
    ctx.beginPath();
    ctx.moveTo(mm(x), 0);
    ctx.lineTo(mm(x), 24);
    ctx.moveTo(mm(x), H);
    ctx.lineTo(mm(x), H - 24);
    ctx.stroke();
  }
  for (let z = 100; z < 700; z += 100) {
    ctx.beginPath();
    ctx.moveTo(0, fy(z));
    ctx.lineTo(24, fy(z));
    ctx.moveTo(W, fy(z));
    ctx.lineTo(W - 24, fy(z));
    ctx.stroke();
  }

  // Launch Area (Bottom-Left: 0..300 x 0..300 mm)
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(mm(0), fy(300), mm(300), mm(300));
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = mm(8);
  ctx.strokeRect(mm(4), fy(296), mm(292), mm(292));

  // Color Sorting Delivery Zones (Right side & Top)
  // RED Zone (1160..1360, 480..660)
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(mm(1160), fy(660), mm(200), mm(180));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mm(1185), fy(635), mm(150), mm(130));

  // GREEN Zone (1160..1360, 260..440)
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(mm(1160), fy(440), mm(200), mm(180));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mm(1185), fy(415), mm(150), mm(130));

  // YELLOW Bonus Zone (620..820, 520..670)
  ctx.fillStyle = '#eab308';
  ctx.fillRect(mm(620), fy(670), mm(200), mm(150));

  // BLUE Tech Hub Circle (1250, 130)
  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(mm(1250), fy(130), mm(85), 0, Math.PI * 2);
  ctx.fill();

  // Main Black Line-Following Track (20 mm wide standard LEGO competition tape)
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = mm(20);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Primary loop exiting Launch Base East -> smooth S-curve -> North -> East -> South
  ctx.beginPath();
  ctx.moveTo(mm(300), fy(150));
  ctx.lineTo(mm(550), fy(150));
  ctx.bezierCurveTo(mm(700), fy(150), mm(700), fy(350), mm(850), fy(350));
  ctx.lineTo(mm(1160), fy(350));
  ctx.stroke();

  // Secondary North branch with T-intersection at X=550, Z=150
  ctx.beginPath();
  ctx.moveTo(mm(550), fy(150));
  ctx.lineTo(mm(550), fy(580));
  ctx.lineTo(mm(1160), fy(580));
  ctx.stroke();

  // Cross-stop marker bars (perpendicular black & red stop lines)
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = mm(18);
  ctx.beginPath();
  ctx.moveTo(mm(980), fy(300));
  ctx.lineTo(mm(980), fy(400));
  ctx.stroke();

  // Color sensor trigger strips across tracks
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(mm(1120), fy(605), mm(30), mm(50));
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(mm(1120), fy(375), mm(30), mm(50));
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(mm(525), fy(430), mm(50), mm(28));

  // Labels
  ctx.fillStyle = '#0369a1';
  ctx.font = 'bold 34px Inter, sans-serif';
  ctx.fillText('LAUNCH BASE', mm(32), fy(40));
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 28px Inter, sans-serif';
  ctx.fillText('ROBOTICS FOR BULGARIA • 1400 × 700 mm', mm(330), fy(40));

  return canvas.toDataURL('image/png');
}

export function generateFllBioGlowMat(): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  // 2362 x 1143 mm -> ~2.066:1 aspect at 2362 x 1143 px (1 px/mm)
  const W = 2362;
  const H = 1143;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const fy = (zMm: number) => H - zMm;

  // Crisp light reef lab mat background so black/white line sensors have high contrast
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, W, H);

  // Decorative subtle BioGlow Reef contours (low saturation so ColorSensor stays clean)
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(1181, fy(571), 240, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(1181, fy(571), 190, 0, Math.PI * 2);
  ctx.fill();

  // Left Launch Area (Quarter circle + Home rectangle, radius 420 mm)
  ctx.fillStyle = '#dbeafe';
  ctx.beginPath();
  ctx.moveTo(0, fy(0));
  ctx.arc(0, fy(0), 430, -Math.PI / 2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 10;
  ctx.stroke();

  // Right Launch Area (Dual FLL Launch Area)
  ctx.fillStyle = '#fee2e2';
  ctx.beginPath();
  ctx.moveTo(W, fy(0));
  ctx.arc(W, fy(0), 430, Math.PI, -Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 10;
  ctx.stroke();

  // Color Mission Zones
  // Bio-Reactor GREEN Zone (Center-North)
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(1060, fy(1080), 242, 160);
  // Luminescent Specimen YELLOW Zone (North-West)
  ctx.fillStyle = '#eab308';
  ctx.fillRect(520, fy(1040), 210, 150);
  // Deep Trench BLUE Zone (North-East)
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(1630, fy(1040), 210, 150);

  // High-contrast White Borders + Black 20mm FLL Guide Lines
  const drawFllLine = (points: [number, number][]) => {
    // White halo border (FLL style: white-black-white)
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 44;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([x, z], idx) => (idx === 0 ? ctx.moveTo(x, fy(z)) : ctx.lineTo(x, fy(z))));
    ctx.stroke();

    // Inner black 20mm line
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 20;
    ctx.beginPath();
    points.forEach(([x, z], idx) => (idx === 0 ? ctx.moveTo(x, fy(z)) : ctx.lineTo(x, fy(z))));
    ctx.stroke();
  };

  // Left Launch highway -> North-West Specimen -> Center Bio-Core
  drawFllLine([
    [360, 220],
    [625, 220],
    [625, 860],
    [1060, 860],
  ]);

  // Right Launch highway -> North-East Trench -> Center Bio-Core
  drawFllLine([
    [2002, 220],
    [1735, 220],
    [1735, 860],
    [1302, 860],
  ]);

  // Southern cross-field transit line
  drawFllLine([
    [625, 380],
    [1735, 380],
  ]);

  // Labels
  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 28px Inter, sans-serif';
  ctx.fillText('LEFT LAUNCH', 35, fy(40));
  ctx.fillStyle = '#b91c1c';
  ctx.fillText('RIGHT LAUNCH', W - 245, fy(40));
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px Inter, sans-serif';
  ctx.fillText('FIRST LEGO LEAGUE • BIOGLOW (2362 × 1143 mm)', 815, fy(45));

  return canvas.toDataURL('image/png');
}

export function generateCustomBlankMat(widthMm = 1600, depthMm = 900): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = widthMm;
  canvas.height = depthMm;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const fy = (zMm: number) => depthMm - zMm;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, widthMm, depthMm);

  // 100mm grid lines
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  for (let x = 0; x <= widthMm; x += 100) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, depthMm);
    ctx.stroke();
  }
  for (let z = 0; z <= depthMm; z += 100) {
    ctx.beginPath();
    ctx.moveTo(0, fy(z));
    ctx.lineTo(widthMm, fy(z));
    ctx.stroke();
  }

  // Launch square
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, fy(280), 280, 276);

  // Sample oval test track
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.roundRect(320, 160, Math.max(400, widthMm - 520), Math.max(300, depthMm - 320), 140);
  ctx.stroke();

  return canvas.toDataURL('image/png');
}
