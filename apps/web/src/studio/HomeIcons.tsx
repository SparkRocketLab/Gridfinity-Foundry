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

export function CollectionIcon() {
  return (
    <svg className="home-card-icon is-flat" viewBox="0 0 120 90" aria-hidden="true">
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M18 28 L18 74 H102 V32 H58 L48 22 H18 Z" fill="#ebf3fd" />
        <path d="M18 36 H102" />
      </g>
    </svg>
  );
}
