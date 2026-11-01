/** Error con un mensaje seguro para mostrarle al usuario. Cualquier otro error se trata como fallo interno. */
export class ErrorNegocio extends Error {}

export class ErrorPermiso extends ErrorNegocio {
  constructor() {
    super("No tienes permiso para hacer esto.");
  }
}
