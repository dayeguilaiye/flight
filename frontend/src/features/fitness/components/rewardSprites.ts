import type { Sprite } from '../../../shared/pixel/sprite'
import { iceCream, sausage } from '../../../shared/pixel/sprites'
import type { RewardKind } from '../types'

export const rewardSprites: Record<RewardKind, Sprite> = {
  ice_cream: iceCream,
  sausage,
}
