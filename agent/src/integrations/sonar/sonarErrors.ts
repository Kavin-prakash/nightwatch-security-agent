export class SonarError extends Error {
  constructor(operation: string, reason: string) {
    super(`SonarQube ${operation}: ${reason}`);
  }
}
