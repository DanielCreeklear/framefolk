export type MotionAction = "idle" | "walk" | "run" | "jump" | "attack" | "turn" | "interact" | "custom";

export interface MotionBeat {
  progress: number;
  pose: string;
  purpose: "anticipation" | "action" | "contact" | "follow-through" | "recovery" | "cycle";
}

export interface MotionPlan {
  action: MotionAction;
  description: string;
  looping: boolean;
  beats: MotionBeat[];
  drawingNotes: string[];
  reviewChecks: string[];
}

const plans: Record<Exclude<MotionAction, "custom">, Omit<MotionPlan, "action" | "description" | "looping">> = {
  idle: {
    beats: [
      { progress: 0, pose: "Pose de repouso", purpose: "cycle" },
      { progress: 0.35, pose: "Respiração ou peso deslocado", purpose: "action" },
      { progress: 0.65, pose: "Pequena acomodação; roupa ou cabelo atrasam", purpose: "follow-through" },
      { progress: 1, pose: "Retorno exato à pose inicial", purpose: "cycle" },
    ],
    drawingNotes: ["Mantenha a silhueta e os pontos de apoio estáveis.", "Anime só detalhes secundários se isso combinar com o pedido."],
    reviewChecks: ["Compare o primeiro e o último quadro para fechar o loop.", "Evite deslocamento involuntário do personagem inteiro."],
  },
  walk: {
    beats: [
      { progress: 0, pose: "Contato: pé esquerdo à frente, direito atrás", purpose: "contact" },
      { progress: 0.25, pose: "Abaixamento: peso recebe o passo", purpose: "action" },
      { progress: 0.5, pose: "Passagem: pernas cruzam sob o corpo", purpose: "action" },
      { progress: 0.75, pose: "Elevação: corpo prepara o próximo contato", purpose: "recovery" },
      { progress: 1, pose: "Contato oposto; repetir o ciclo", purpose: "cycle" },
    ],
    drawingNotes: ["Use um arco para cabeça e quadril; mantenha o pé de apoio plantado.", "Braços e cabelo acompanham com atraso leve, sem competir com as pernas."],
    reviewChecks: ["A troca de apoio deve ser clara na silhueta.", "O primeiro e o último contato precisam formar um loop sem salto."],
  },
  run: {
    beats: [
      { progress: 0, pose: "Contato inclinado para a frente", purpose: "contact" },
      { progress: 0.2, pose: "Compressão curta após o apoio", purpose: "action" },
      { progress: 0.45, pose: "Suspensão: ambos os pés no ar", purpose: "action" },
      { progress: 0.7, pose: "Contato do lado oposto; roupa fica para trás", purpose: "follow-through" },
      { progress: 1, pose: "Suspensão equivalente ao início do próximo ciclo", purpose: "cycle" },
    ],
    drawingNotes: ["Incline o corpo na direção do movimento.", "Separe claramente contato, compressão e suspensão."],
    reviewChecks: ["Verifique alternância dos lados e altura do corpo.", "Não deixe os dois pés parecerem apoiados durante a suspensão."],
  },
  jump: {
    beats: [
      { progress: 0, pose: "Pose inicial", purpose: "action" },
      { progress: 0.18, pose: "Antecipação: agachar e levar braços para trás", purpose: "anticipation" },
      { progress: 0.4, pose: "Impulso: estender pernas e braços", purpose: "action" },
      { progress: 0.62, pose: "Ápice: corpo suspenso, extremidades continuam", purpose: "follow-through" },
      { progress: 0.82, pose: "Pouso: comprimir no contato", purpose: "contact" },
      { progress: 1, pose: "Recuperação e estabilização", purpose: "recovery" },
    ],
    drawingNotes: ["A trajetória do centro do corpo deve formar um arco.", "Mantenha o ponto de contato com o chão coerente."],
    reviewChecks: ["A antecipação deve preceder o impulso.", "O pouso precisa ter contato e recuperação, não apenas trocar a posição."],
  },
  attack: {
    beats: [
      { progress: 0, pose: "Guarda ou pose inicial", purpose: "action" },
      { progress: 0.2, pose: "Antecipação: torção e recuo", purpose: "anticipation" },
      { progress: 0.48, pose: "Contato: pose de maior extensão", purpose: "contact" },
      { progress: 0.7, pose: "Continuação do movimento após o contato", purpose: "follow-through" },
      { progress: 1, pose: "Recuperação para uma pose legível", purpose: "recovery" },
    ],
    drawingNotes: ["Use uma linha de ação clara e um arco para o membro ou objeto.", "Mantenha rosto, arma e ponto de contato alinhados entre quadros."],
    reviewChecks: ["O quadro de contato deve ser fácil de identificar.", "Não faça todas as partes começarem e pararem ao mesmo tempo."],
  },
  turn: {
    beats: [
      { progress: 0, pose: "Orientação inicial", purpose: "action" },
      { progress: 0.2, pose: "Antecipação: olhar ou cabeça inicia", purpose: "anticipation" },
      { progress: 0.55, pose: "Passagem: formas comprimidas e sobrepostas", purpose: "action" },
      { progress: 0.8, pose: "Nova orientação; corpo termina depois da cabeça", purpose: "follow-through" },
      { progress: 1, pose: "Acomodação na pose final", purpose: "recovery" },
    ],
    drawingNotes: ["Preserve tamanho e traços de identidade durante a rotação.", "Alterne cabeça, tronco e acessórios em tempos ligeiramente diferentes."],
    reviewChecks: ["A orientação final deve ser inequívoca.", "Observe a silhueta nos quadros de passagem para detectar deformações."],
  },
  interact: {
    beats: [
      { progress: 0, pose: "Pose de aproximação", purpose: "action" },
      { progress: 0.22, pose: "Antecipação: olhar e mão se orientam ao alvo", purpose: "anticipation" },
      { progress: 0.55, pose: "Contato com o objeto ou cenário", purpose: "contact" },
      { progress: 0.78, pose: "Reação: objeto ou corpo responde", purpose: "follow-through" },
      { progress: 1, pose: "Acomodação com estado atualizado", purpose: "recovery" },
    ],
    drawingNotes: ["Mantenha o objeto no mesmo lugar de contato em todos os quadros.", "Desenhe a reação do objeto ou cenário quando isso fizer parte da ação."],
    reviewChecks: ["A mão deve alcançar o alvo sem atravessá-lo.", "O estado depois da ação deve continuar igual nos quadros seguintes."],
  },
};

export function createMotionPlan(action: MotionAction, description = "", looping = false): MotionPlan {
  if (action === "custom") {
    return {
      action,
      description: description.trim(),
      looping,
      beats: [
        { progress: 0, pose: "Pose inicial legível", purpose: "action" },
        { progress: 0.2, pose: "Preparação, se a ação pedir", purpose: "anticipation" },
        { progress: 0.5, pose: "Momento principal ou contato", purpose: "contact" },
        { progress: 0.75, pose: "Continuação e reação", purpose: "follow-through" },
        { progress: 1, pose: looping ? "Retorno coerente ao início" : "Pose final estabilizada", purpose: looping ? "cycle" : "recovery" },
      ],
      drawingNotes: ["Escolha pontos de apoio e uma linha de ação antes de detalhar.", "Varie o espaçamento dos quadros conforme aceleração e desaceleração; não distribua poses mecanicamente."],
      reviewChecks: ["Confira a silhueta em cada pose-chave.", "Compare quadros vizinhos e reprodução em velocidade real.", looping ? "Confira a emenda entre o último e o primeiro quadro." : "Confira se a pose final comunica a conclusão da ação."],
    };
  }
  return { action, description: description.trim(), looping, ...structuredClone(plans[action]) };
}
