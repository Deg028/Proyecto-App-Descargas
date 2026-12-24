// Colores del tema «Brasa» de Tonea (los mismos que public/style.css): rojo Ancona #550108, amarillo Van Gogh
// #F5B70A y negro carbón #312520.
export const C = {
  bg: '#16100D', surface: '#201813', surface2: '#312520', border: '#3B2D26',
  ink: '#FBF1E3', muted: '#C9B7A6', accent: '#F5B70A', accentInk: '#2A1A10', brand: '#550108', brandInk: '#FFE7B8',
  danger: '#FF8E7E', success: '#86D9A8', overlay: 'rgba(10,6,4,.72)'
};

export const fmtDur = s => {
  s = Math.round(Number(s) || 0);
  if (!s) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
};

export const fmtSize = b => {
  b = Number(b) || 0;
  if (!b) return '';
  return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
};
