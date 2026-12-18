// Reduce una imagen a un máximo de 1000 px de lado (JPEG) para que
// pese poco y se guarde junto al mensaje.
const LADO_MAXIMO = 1000;

export function reducirImagen(archivo: File): Promise<string> {

  return new Promise((resolve, reject) => {

    const url = URL.createObjectURL(archivo);
    const imagen = new Image();

    imagen.onload = () => {

      const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
      const lienzo = document.createElement("canvas");

      lienzo.width = Math.round(imagen.width * escala);
      lienzo.height = Math.round(imagen.height * escala);

      lienzo.getContext("2d")!.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);

      URL.revokeObjectURL(url);
      resolve(lienzo.toDataURL("image/jpeg", 0.8));
    };

    imagen.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen"));
    };

    imagen.src = url;
  });
}
