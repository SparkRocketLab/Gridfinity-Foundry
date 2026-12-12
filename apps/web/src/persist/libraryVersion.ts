export class LibraryVersionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LibraryVersionError";
  }
}

export function newerLibraryMessage(found: number, supported: number): string {
  return `This library was written by a newer Gridfinity Foundry (schema ${found}, this build supports ${supported}).`;
}
