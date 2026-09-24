import baseplatePhoto from "./home-baseplate.png";
import binPhoto from "./home-bin.png";
import cutoutPhoto from "./home-cutout.png";
import labelsPhoto from "./home-labels.png";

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

export function MeshCutoutIcon() {
  return (
    <svg className="home-card-photo home-card-svg" viewBox="0 0 120 90" aria-hidden="true">
      <rect
        x="18"
        y="28"
        width="84"
        height="48"
        rx="8"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        d="M40 52 L52 34 L68 34 L80 52 L68 70 L52 70 Z"
        fill="currentColor"
        opacity="0.35"
      />
      <path
        d="M46 52 L55 38 L65 38 L74 52 L65 66 L55 66 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LabelsIcon() {
  return (
    <img
      className="home-card-photo"
      src={labelsPhoto}
      alt=""
      draggable={false}
    />
  );
}
