import { ptBR, type Strings } from './pt-BR';

// Single active locale for now; swap the object to localize (keys are typed).
const locale: Strings = ptBR;
export const t = locale;
