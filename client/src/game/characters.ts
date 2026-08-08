import suYanArt from '../../assets/images/characters/npc-su-yan.png'
import guQingheArt from '../../assets/images/characters/npc-gu-qinghe.png'
import wenQiuArt from '../../assets/images/characters/npc-wen-qiu.png'
import elderXuanArt from '../../assets/images/characters/npc-elder-xuan.png'
import luJingchenArt from '../../assets/images/characters/npc-lu-jingchen.png'
import duelGuideArt from '../../assets/images/characters/npc-duel-guide.png'
import warehouseGuardArt from '../../assets/images/characters/npc-warehouse-guard.png'
import tavernGuestArt from '../../assets/images/characters/npc-tavern-guest.png'
import outerDiscipleArt from '../../assets/images/characters/npc-outer-disciple.png'
import duelSpectatorArt from '../../assets/images/characters/npc-duel-spectator.png'

export type CharacterProfile = { art: string; texture: string }

const profile = (art: string, texture: string): CharacterProfile => ({ art, texture })

export const CHARACTER_PROFILES: Record<string, CharacterProfile> = {
  'su-yan': profile(suYanArt, 'npc-su-yan'),
  'gu-qinghe': profile(guQingheArt, 'npc-gu-qinghe'),
  'wen-qiu': profile(wenQiuArt, 'npc-wen-qiu'),
  'elder-xuan': profile(elderXuanArt, 'npc-elder-xuan'),
  'lu-jingchen': profile(luJingchenArt, 'npc-lu-jingchen'),
  'duel-guide': profile(duelGuideArt, 'npc-duel-guide'),
  'warehouse-guard': profile(warehouseGuardArt, 'npc-warehouse-guard'),
  'council-guard': profile(warehouseGuardArt, 'npc-warehouse-guard'),
  'tavern-guest': profile(tavernGuestArt, 'npc-tavern-guest'),
  'plaza-disciple': profile(outerDiscipleArt, 'npc-outer-disciple'),
  'workshop-disciple': profile(outerDiscipleArt, 'npc-outer-disciple'),
  'library-disciple': profile(outerDiscipleArt, 'npc-outer-disciple'),
  'duel-spectator': profile(duelSpectatorArt, 'npc-duel-spectator'),
  'weekly-spectator': profile(duelSpectatorArt, 'npc-duel-spectator'),
}

export const CHARACTER_TEXTURES = Array.from(new Map(Object.values(CHARACTER_PROFILES).map((item) => [item.texture, item.art])).entries())

export function characterArt(id: string) {
  return CHARACTER_PROFILES[id]?.art
}

export function characterTexture(id: string) {
  return CHARACTER_PROFILES[id]?.texture
}
