import type { ComponentType } from "react";
import type { StudioProduct } from "./types";
import { BaseplateIcon, BoxIcon, CollectionIcon, CutoutIcon } from "./HomeIcons";

type ModelCard = {
  id: StudioProduct;
  title: string;
  description: string;
  action: string;
  available: boolean;
  badge?: string;
  icon: ComponentType;
};

const CARDS: ModelCard[] = [
  {
    id: "box",
    title: "Box",
    description: "Make a custom box with full control over dimensions and wall placement",
    action: "Create a box",
    available: false,
    icon: BoxIcon,
  },
  {
    id: "baseplate",
    title: "Baseplate",
    description: "A simple baseplate grid creator",
    action: "Create a baseplate",
    available: true,
    icon: BaseplateIcon,
  },
  {
    id: "inserts",
    title: "Cutout",
    description: "Photograph tools and create custom fitted Gridfinity inserts",
    action: "Create a cutout",
    available: true,
    icon: CutoutIcon,
  },
  {
    id: "collection",
    title: "Collection",
    description: "Group multiple models in one collection on a shared grid",
    action: "Create a collection",
    available: false,
    badge: "New",
    icon: CollectionIcon,
  },
];

type HomeScreenProps = {
  onChoose: (product: StudioProduct) => void;
};

export function HomeScreen({ onChoose }: HomeScreenProps) {
  return (
    <main className="home">
      <div className="home-inner">
        <p className="home-kicker">Get started</p>
        <h2 className="home-title">Choose model type</h2>
        <ul className="home-grid">
          {CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <li key={card.id}>
                <article className={`home-card${card.available ? "" : " is-soon"}`}>
                  {card.badge ? <span className="home-card-badge">{card.badge}</span> : null}
                  <div className="home-card-art" aria-hidden="true">
                    <Icon />
                  </div>
                  <h3>{card.title}</h3>
                  <p>{card.description}</p>
                  <button
                    type="button"
                    className="home-card-action"
                    disabled={!card.available}
                    onClick={() => onChoose(card.id)}
                  >
                    {card.available ? card.action : "Coming soon"}
                    {card.available ? <span aria-hidden="true"> →</span> : null}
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
