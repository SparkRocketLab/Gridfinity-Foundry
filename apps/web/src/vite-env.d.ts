/// <reference types="vite/client" />

declare module "*?worker" {
  const WorkerFactory: {
    new (): Worker;
  };
  export default WorkerFactory;
}

declare module "heic2any" {
  export type Heic2AnyOptions = {
    blob: Blob;
    toType?: string;
    quality?: number;
  };
  export default function heic2any(
    options: Heic2AnyOptions,
  ): Promise<Blob | Blob[]>;
}
