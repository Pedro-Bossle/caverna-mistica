import { asset, logoCasa } from '../lib/plataforma';

/**
 * Logo para uso no jsPDF: a logo da casa (Dados da casa) ou, sem ela, a da plataforma.
 */
export const carregarLogoBase64 = (): Promise<string | null> =>
  new Promise((resolve) => {
    const daCasa = logoCasa();
    if (daCasa && daCasa.startsWith('data:image')) {
      resolve(daCasa);
      return;
    }
    const tryLoad = (src: string, onError: () => void) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = src;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = onError;
    };

    tryLoad(asset('/images/logo-plataforma.png'), () => resolve(null));
  });
