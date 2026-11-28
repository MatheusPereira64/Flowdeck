export class NotFoundError extends Error {
  readonly statusCode = 404;
  constructor(entity: string, id: string) {
    super(`${entity} não encontrado(a): ${id}`);
    this.name = 'NotFoundError';
  }
}

export class DomainError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}
