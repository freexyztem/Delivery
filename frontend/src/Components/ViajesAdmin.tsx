import { API_URL } from "../Services/api";

const ADMIN_URL = new URL("/admin/", API_URL).href;

export default function ViajesAdmin() {
  return (
    <section>
      <h2>Panel de administración</h2>
      <p>Esta pantalla todavía está en construcción.</p>
      <p>
        Mientras tanto, puedes gestionar los datos en el{" "}
        <a href={ADMIN_URL}>panel de Django</a>.
      </p>
    </section>
  );
}
