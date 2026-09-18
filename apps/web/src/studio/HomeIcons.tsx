import baseplatePhoto from "./home-baseplate.png";
import binPhoto from "./home-bin.png";
import cutoutPhoto from "./home-cutout.png";

export function BoxIcon() {
  return (
    <img className="home-card-photo" src={binPhoto} alt="" draggable={false} />
  );
}

export function BaseplateIcon() {
  return (
    <img className="home-card-photo" src={baseplatePhoto} alt="" draggable={false} />
  );
}

export function CutoutIcon() {
  return (
    <img className="home-card-photo" src={cutoutPhoto} alt="" draggable={false} />
  );
}

export function LabelsIcon() {
  return (
    <svg className="home-card-icon" viewBox="0 0 160 96" aria-hidden="true">
      <rect x="18" y="28" width="124" height="40" rx="6" fill="#fff" stroke="#c9ced6" />
      <rect x="26" y="36" width="18" height="24" rx="3" fill="#1c1f26" />
      <rect x="52" y="38" width="54" height="10" rx="2" fill="#1c1f26" />
      <rect x="52" y="52" width="36" height="6" rx="2" fill="#8b93a0" />
      <rect x="118" y="36" width="16" height="16" rx="2" fill="#1c1f26" />
    </svg>
  );
}
