import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import {
  deleteProject,
  listProjects,
  renameProject,
  type ProjectSummary,
} from "../persist/projectStore";
import type { StudioProduct } from "./types";
import { BaseplateIcon, BoxIcon, CutoutIcon, LabelsIcon, MeshCutoutIcon } from "./HomeIcons";
import { designsForProduct, recentDesigns } from "./homeLibrary";
import { LucideIcon } from "./LucideIcon";

type ModelCard = {
  id: StudioProduct;
  title: string;
  description: string;
  action: string;
  savedLabel: string;
  icon: ComponentType;
};

const CARDS: ModelCard[] = [
  {
    id: "box",
    title: "Bin",
    description: "Create open Gridfinity bins with magnets and label ledges",
    action: "Create a bin",
    savedLabel: "bins",
    icon: BoxIcon,
  },
  {
    id: "baseplate",
    title: "Baseplate",
    description: "A simple baseplate grid creator",
    action: "Create a baseplate",
    savedLabel: "baseplates",
    icon: BaseplateIcon,
  },
  {
    id: "inserts",
    title: "Cutout",
    description: "Photograph tools and create custom fitted Gridfinity inserts",
    action: "Create a cutout",
    savedLabel: "cutouts",
    icon: CutoutIcon,
  },
  {
    id: "meshCutout",
    title: "3D Cutout",
    description: "Upload STL or STEP models and cut a clearance-fit cavity",
    action: "Create a 3D cutout",
    savedLabel: "3D cutouts",
    icon: MeshCutoutIcon,
  },
  {
    id: "labels",
    title: "Labels",
    description: "Print fastener and bin labels for 9 mm and 12 mm tape",
    action: "Create labels",
    savedLabel: "labels",
    icon: LabelsIcon,
  },
];

const PRODUCT_LABEL: Record<LibraryProduct, string> = {
  baseplate: "Baseplate",
  box: "Bin",
  inserts: "Cutout",
  meshCutout: "3D Cutout",
  labels: "Labels",
};

type LibraryProduct = ProjectSummary["product"];

type HomeScreenProps = {
  onChoose: (product: StudioProduct) => void;
  onOpen: (id: string) => void;
  refreshKey: number;
  libraryError: string | null;
};

function formatUpdated(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function HomeScreen({
  onChoose,
  onOpen,
  refreshKey,
  libraryError,
}: HomeScreenProps) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [picker, setPicker] = useState<StudioProduct | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listProjects()
      .then((rows) => {
        if (!cancelled) {
          setProjects(rows);
          setListError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setListError(
            error instanceof Error ? error.message : "Could not load designs",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!picker) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPicker(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [picker]);

  const rename = (project: ProjectSummary) => {
    const next = window.prompt("Design name", project.title);
    if (next === null) {
      return;
    }
    const title = next.trim();
    if (!title || title === project.title) {
      return;
    }
    void renameProject(project.id, title)
      .then(() => listProjects())
      .then(setProjects)
      .catch((error: unknown) => {
        setListError(
          error instanceof Error ? error.message : "Could not rename design",
        );
      });
  };

  const remove = (project: ProjectSummary) => {
    if (!window.confirm(`Delete “${project.title}”?`)) {
      return;
    }
    void deleteProject(project.id)
      .then(() => listProjects())
      .then(setProjects)
      .catch((error: unknown) => {
        setListError(
          error instanceof Error ? error.message : "Could not delete design",
        );
      });
  };

  const notice = libraryError ?? listError;
  const recent = recentDesigns(projects);
  const pickerCard = CARDS.find((card) => card.id === picker) ?? null;
  const pickerDesigns = picker ? designsForProduct(projects, picker) : [];

  return (
    <main className="home">
      <div className="home-inner">
        <div className="home-stage">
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
                  <div className="home-card-actions">
                    <button
                      type="button"
                      className="home-card-action"
                      onClick={() => onChoose(card.id)}
                    >
                      {card.action}
                      <span aria-hidden="true"> →</span>
                    </button>
                    <button
                      type="button"
                      className="home-card-open"
                      onClick={() => setPicker(card.id)}
                    >
                      Open a saved design
                    </button>
                  </div>
                </article>
              </li>
            );
          })}
          </ul>
        </div>
      </div>
      <aside className="home-library" aria-label="Recent designs">
        <h2 className="home-library-title">Recent designs</h2>
        {notice ? <p className="error home-notice">{notice}</p> : null}
        {recent.length === 0 ? (
          <p className="hint">Save a design to keep it on this computer.</p>
        ) : (
          <ul className="home-library-list">
            {recent.map((project) => (
              <li key={project.id} className="home-library-row">
                <div className="home-library-main">
                  <button
                    type="button"
                    className="home-library-name"
                    onClick={() => onOpen(project.id)}
                  >
                    {project.title}
                  </button>
                  <span className="home-library-meta">
                    {PRODUCT_LABEL[project.product]}
                    {formatUpdated(project.updatedAt)
                      ? ` · ${formatUpdated(project.updatedAt)}`
                      : ""}
                  </span>
                </div>
                <div className="home-library-actions">
                  <button
                    type="button"
                    className="toolbar-btn home-library-rename"
                    aria-label={`Rename ${project.title}`}
                    title="Rename"
                    onClick={() => rename(project)}
                  >
                    <LucideIcon name="pencil-line" />
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn danger home-library-delete"
                    aria-label={`Delete ${project.title}`}
                    title="Delete"
                    onClick={() => remove(project)}
                  >
                    <LucideIcon name="trash" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </aside>
      {pickerCard ? (
        <div
          className="library-dialog-backdrop"
          role="presentation"
          onClick={() => setPicker(null)}
        >
          <div
            className="library-dialog"
            role="dialog"
            aria-labelledby="open-saved-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="open-saved-title">Saved {pickerCard.savedLabel}</h2>
            {pickerDesigns.length === 0 ? (
              <p className="hint">No saved {pickerCard.savedLabel} yet.</p>
            ) : (
              <ul className="home-library-list open-saved-list">
                {pickerDesigns.map((project) => (
                  <li key={project.id}>
                    <button
                      type="button"
                      className="open-saved-item"
                      onClick={() => {
                        setPicker(null);
                        onOpen(project.id);
                      }}
                    >
                      <span className="home-library-name">{project.title}</span>
                      <span className="home-library-meta">
                        {formatUpdated(project.updatedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="library-dialog-actions">
              <button type="button" onClick={() => setPicker(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
