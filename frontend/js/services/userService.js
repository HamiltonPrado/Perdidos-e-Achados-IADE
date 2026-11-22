import { api } from './api.js';
import { User } from '../models/User.js';
import { prepararFoto } from '../utilities/tools.js';

export const userService = {
  // GET /api/me: a conta da sessão, sempre lida do servidor.
  async getMe() {
    const { utilizador } = await api.get('/me');
    return new User(utilizador);
  },

  // PATCH /api/me (multipart): nome e, se mudou, a foto nova ou o pedido para a remover.
  // A foto é reduzida a JPEG antes de enviar (o servidor aceita até 2 MiB).
  async update(dados) {
    const formData = new FormData();
    formData.append('nome', dados.nome);
    if (dados.foto instanceof File) {
      formData.append('foto', await prepararFoto(dados.foto, 1, 600), 'perfil.jpg');
    }
    if (dados.foto === null) formData.append('removerFoto', 'true');

    const { utilizador } = await api.patch('/me', formData);
    return new User(utilizador);
  },
};
