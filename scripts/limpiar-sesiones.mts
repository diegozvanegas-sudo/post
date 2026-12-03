import { limpiarSesionesVencidas } from "@/server/auth/limpieza";
import { cerrarPool } from "@/server/db/pool";

// Para programarlo en el servidor (por ejemplo, una vez al día). Usa los mismos roles que la web.
const { negocios, plataforma } = await limpiarSesionesVencidas();
console.log(`Sesiones vencidas borradas: ${negocios} de negocios y ${plataforma} de plataforma.`);
await cerrarPool();
