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
