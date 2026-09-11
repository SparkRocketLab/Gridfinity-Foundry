import baseplatePhoto from "./home-baseplate.png";
import cutoutPhoto from "./home-cutout.png";

export function BoxIcon() {
  return (
    <svg className="home-card-icon" viewBox="0 0 180 130" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round">
        <path d="M90 18 L154 48 L154 102 L90 128 L26 102 L26 48 Z" fill="#e8f1fd" />
        <path d="M90 18 L154 48 L90 76 L26 48 Z" fill="#d3e4fb" />
        <path d="M90 76 L154 48 L154 102 L90 128 Z" fill="#f0f6fe" />
        <path d="M90 76 V128" />
        <path d="M58 61 V112" />
        <path d="M122 61 V112" />
        <path d="M42 86 L90 108 L138 86" />
        <path d="M58 61 L90 76 L122 61" />
      </g>
    </svg>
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
