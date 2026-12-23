import type { DayMap } from '../types'

/**
 * The maps of the Xiamen days, by date. Coordinates are WGS-84 from OpenStreetMap; those marked "estimated"
 * are placed along their street because OSM has no such address.
 * A positive `bend` bows to the right of travel, so a way there and its way back share a sign to stay apart.
 */
export const xiamenMaps: Record<string, DayMap> = {
  '2026-12-25': {
    whole: {
      bounds: [118.0577, 24.448, 118.1981, 24.558],
      points: [
        { id: 'airport', label: '机场', at: [118.14205, 24.54733], kind: 'airport', labelAt: 'above' },
        // estimated: OSM has no 展鸿路 167
        { id: 'hotel', entry: 'd1-hotel', label: '酒店', at: [118.1845, 24.4761], kind: 'hotel', labelAt: 'below' },
        { id: 'old-town', entry: 'd1-old-town', label: '老城', at: [118.0713, 24.4586], kind: 'area', labelAt: 'left' },
      ],
      legs: [
        { from: 'airport', to: 'hotel', mode: 'taxi', label: '约 35 分', bend: 0.15 },
        { from: 'hotel', to: 'old-town', mode: 'taxi', label: '约 40 分', bend: 0.14 },
        { from: 'old-town', to: 'hotel', mode: 'taxi', label: '约 40 分', bend: 0.14 },
      ],
    },
    close: {
      area: 'old-town',
      bounds: [118.0682, 24.454, 118.0761, 24.4633],
      points: [
        // estimated: 大同路 48
        { id: 'beef', entry: 'd1-beef', label: '九市牛肉', at: [118.0699, 24.45808], kind: 'eat', labelAt: 'left' },
        // estimated: 大元路 19
        { id: 'wuxiang', entry: 'd1-wuxiang', label: '阿杰五香', at: [118.07135, 24.45935], kind: 'eat', labelAt: 'left' },
        { id: 'market', entry: 'd1-market', label: '八市', at: [118.06971, 24.46096], kind: 'see', labelAt: 'left' },
        // estimated: 开禾路 85
        { id: 'seafood', entry: 'd1-seafood', label: '小庄小炒', at: [118.06967, 24.46191], kind: 'eat', labelAt: 'right' },
        { id: 'zhongshan', entry: 'd1-zhongshan', label: '中山路', at: [118.0746, 24.45655], kind: 'see', labelAt: 'right' },
        { id: 'shacha', entry: 'd1-shacha', label: '大中沙茶面', at: [118.07202, 24.45654], kind: 'eat', labelAt: 'above' },
        { id: 'lujiang', entry: 'd1-lujiang', label: '鹭江道', at: [118.0697, 24.4553], kind: 'see', labelAt: 'below' },
      ],
      legs: [
        { from: 'beef', to: 'wuxiang', mode: 'walk' },
        { from: 'wuxiang', to: 'market', mode: 'walk' },
        { from: 'market', to: 'seafood', mode: 'walk' },
        { from: 'seafood', to: 'zhongshan', mode: 'walk', bend: -0.08 },
        { from: 'zhongshan', to: 'shacha', mode: 'walk' },
        { from: 'shacha', to: 'lujiang', mode: 'walk' },
      ],
    },
  },
  '2026-12-26': {
    whole: {
      bounds: [118.047, 24.432, 118.199, 24.487],
      points: [
        // estimated: OSM has no 展鸿路 167
        { id: 'hotel', entry: 'd2-taxi', label: '酒店', at: [118.1845, 24.4761], kind: 'hotel', labelAt: 'below' },
        // At this distance the two piers and the island are one place; the close-up takes them apart.
        { id: 'gulangyu', entry: 'd2-ferry', label: '鼓浪屿', at: [118.0638, 24.4515], kind: 'area', fixed: '09:45 开船', labelAt: 'left' },
        { id: 'shapowei', entry: 'd2-shapowei', label: '沙坡尾', at: [118.0822, 24.4412], kind: 'eat', labelAt: 'below' },
      ],
      legs: [
        { from: 'hotel', to: 'gulangyu', mode: 'taxi', label: '约 40 分', bend: 0.14 },
        { from: 'gulangyu', to: 'shapowei', mode: 'taxi', label: '约 30 分', bend: -0.2, labelNudge: [46, 2] },
        { from: 'shapowei', to: 'hotel', mode: 'taxi', label: '约 40 分', bend: -0.12 },
      ],
    },
    close: {
      area: 'gulangyu',
      bounds: [118.0495, 24.4395, 118.0705, 24.466],
      points: [
        { id: 'first-pier', entry: 'd2-ferry', label: '第一码头', at: [118.06656, 24.464], kind: 'pier', fixed: '09:45 开船', labelAt: 'right' },
        { id: 'neicuoao', entry: 'd2-ferry', label: '内厝澳码头', at: [118.0537, 24.4491], kind: 'pier', labelAt: 'left' },
        { id: 'academy', entry: 'd2-academy', label: '美院', at: [118.05504, 24.44802], kind: 'see', labelAt: 'right' },
        { id: 'meihua', entry: 'd2-meihua', label: '美华沙滩', at: [118.05723, 24.44411], kind: 'see', labelAt: 'left' },
        { id: 'gangzihou', entry: 'd2-gangzihou', label: '港仔后沙滩', at: [118.06202, 24.44192], kind: 'see', labelAt: 'below' },
        { id: 'shuzhuang', entry: 'd2-shuzhuang', label: '菽庄花园', at: [118.06453, 24.44139], kind: 'see', labelAt: 'right' },
        { id: 'sunlight', entry: 'd2-sunlight', label: '日光岩', at: [118.06226, 24.44463], kind: 'see', labelAt: 'left' },
        { id: 'longtou', entry: 'd2-longtou', label: '龙头路', at: [118.06761, 24.44762], kind: 'eat', labelAt: 'right' },
        // estimated: where 三明路 meets 鼓新路
        { id: 'corner', entry: 'd2-villas', label: '最美转角', at: [118.06253, 24.45217], kind: 'see', labelAt: 'left' },
        { id: 'sanqiutian', entry: 'd2-return', label: '三丘田码头', at: [118.0642, 24.4524], kind: 'pier', labelAt: 'right' },
        { id: 'ferry-pier', entry: 'd2-return', label: '轮渡码头', at: [118.06821, 24.45737], kind: 'pier', labelAt: 'right' },
      ],
      legs: [
        { from: 'first-pier', to: 'neicuoao', mode: 'ferry', label: '约 15 分', bend: 0.12 },
        { from: 'neicuoao', to: 'academy', mode: 'walk' },
        { from: 'academy', to: 'meihua', mode: 'walk' },
        { from: 'meihua', to: 'gangzihou', mode: 'walk' },
        { from: 'gangzihou', to: 'shuzhuang', mode: 'walk' },
        { from: 'shuzhuang', to: 'sunlight', mode: 'walk' },
        { from: 'sunlight', to: 'longtou', mode: 'walk' },
        { from: 'longtou', to: 'corner', mode: 'walk' },
        { from: 'corner', to: 'sanqiutian', mode: 'walk' },
        { from: 'sanqiutian', to: 'ferry-pier', mode: 'ferry', label: '约 7 分', labelNudge: [-44, -4] },
      ],
    },
  },
  '2026-12-27': {
    whole: {
      bounds: [118.072, 24.444, 118.1956, 24.5475],
      points: [
        // estimated: OSM has no 展鸿路 167
        { id: 'hotel', entry: 'd3-checkout', label: '酒店', at: [118.1845, 24.4761], kind: 'hotel', labelAt: 'below' },
        { id: 'garden', entry: 'd3-to-airport', label: '植物园', at: [118.0918, 24.454], kind: 'area', fixed: '13:40 去机场', labelAt: 'left' },
        { id: 'airport', entry: 'd3-flight', label: '机场', at: [118.1263, 24.53749], kind: 'airport', fixed: '16:40 起飞', labelAt: 'above' },
      ],
      legs: [
        { from: 'hotel', to: 'garden', mode: 'taxi', label: '约 35 分', bend: 0.14 },
        { from: 'garden', to: 'airport', mode: 'taxi', label: '约 40 分', bend: -0.15 },
      ],
    },
    close: {
      area: 'garden',
      bounds: [118.0877, 24.4509, 118.0976, 24.4578],
      points: [
        { id: 'west-gate', entry: 'd3-luggage', label: '西门', at: [118.0892, 24.45644], kind: 'gate', labelAt: 'above' },
        { id: 'lake', entry: 'd3-wanshi', label: '万石湖', at: [118.09058, 24.45549], kind: 'see', labelAt: 'right' },
        { id: 'rainforest', entry: 'd3-rainforest', label: '雨林世界', at: [118.09285, 24.45222], kind: 'see', labelAt: 'below' },
        { id: 'succulent', entry: 'd3-succulent', label: '多肉植物区', at: [118.09611, 24.45226], kind: 'see', labelAt: 'below' },
        { id: 'cable', entry: 'd3-cable', label: '索道站', at: [118.08915, 24.4553], kind: 'gate', fixed: '11:00 索道', labelAt: 'below', flagNudge: [10, 54] },
      ],
      legs: [
        { from: 'west-gate', to: 'lake', mode: 'walk' },
        { from: 'lake', to: 'rainforest', mode: 'walk' },
        { from: 'rainforest', to: 'succulent', mode: 'walk' },
        { from: 'succulent', to: 'west-gate', mode: 'walk', bend: 0.15 },
        { from: 'west-gate', to: 'cable', mode: 'walk' },
      ],
    },
  },
}
