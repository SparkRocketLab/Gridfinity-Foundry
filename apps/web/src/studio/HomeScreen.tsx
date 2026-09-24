import type { ComponentType } from "react";
import type { StudioProduct } from "./types";
import { BaseplateIcon, BoxIcon, CutoutIcon, LabelsIcon, MeshCutoutIcon } from "./HomeIcons";

type ModelCard = {
  id: StudioProduct;
  title: string;
  description: string;
  action: string;
  icon: ComponentType;
};

const CARDS: ModelCard[] = [
  {
    id: "box",
    title: "Bin",
    description: "Create open Gridfinity bins with magnets and label ledges",
    action: "Create a bin",
    icon: BoxIcon,
  },
  {
    id: "baseplate",
    title: "Baseplate",
    description: "A simple baseplate grid creator",
    action: "Create a baseplate",
    icon: BaseplateIcon,
  },
  {
    id: "inserts",
    title: "Cutout",
    description: "Photograph tools and create custom fitted Gridfinity inserts",
    action: "Create a cutout",
    icon: CutoutIcon,
  },
  {
    id: "meshCutout",
    title: "3D Cutout",
    description: "Upload STL or STEP models and cut a clearance-fit cavity",
    action: "Create a 3D cutout",
    icon: MeshCutoutIcon,
  },
  {
    id: "labels",
    title: "Labels",
    description: "Print fastener and bin labels for 9 mm and 12 mm tape",
    action: "Create labels",
    icon: LabelsIcon,
  },
];

type HomeScreenProps = {
  onChoose: (product: StudioProduct) => void;
};

export function HomeScreen({ onChoose }: HomeScreenProps) {
  return (
    <main className="home">
      <div className="home-inner">
        <h2 className="home-title">Choose model type</h2>
        <ul className="home-grid">
          {CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <li key={card.id}>
                <article className="home-card">
                  <div className="home-card-art" aria-hidden="true">
                    <Icon />
                  </div>
                  <h3>{card.title}</h3>
                  <p>{card.description}</p>
                  <button
                    type="button"
                    className="home-card-action"
                    onClick={() => onChoose(card.id)}
                  >
                    {card.action}
                    <span aria-hidden="true"> →</span>
                  </button>
                </article>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
