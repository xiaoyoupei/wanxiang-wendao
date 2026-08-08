import { useEffect, useRef } from 'react'
import Phaser from 'phaser'
import { io, type Socket } from 'socket.io-client'
import tavernArt from '../../assets/images/酒馆调查场景-交互版.png'
import warehouseArt from '../../assets/images/外门仓库-交互版.png'
import workshopArt from '../../assets/images/洞府工坊-交互版.png'
import libraryArt from '../../assets/images/藏经阁-交互版.png'
import councilArt from '../../assets/images/宗门议事厅-交互版.png'
import duelArt from '../../assets/images/论剑坪-交互版.png'
import weeklyArt from '../../assets/images/周赛秘境-交互版.png'
import plazaArt from '../../assets/images/外门广场-交互版.png'
import playerIdleArt from '../../assets/images/characters/player-idle.png'
import { CHARACTER_TEXTURES, characterTexture } from './characters'
import { currentLocale, uiText } from '../i18n'

export type WorldPlayer = { id: string; name: string; realm: string; x: number; y: number; sceneId?: SceneId }
export type SceneId = 'plaza' | 'tavern' | 'warehouse' | 'workshop' | 'library' | 'council' | 'duel' | 'weekly'
export type WorldInteraction = { kind: 'npc' | 'evidence' | 'facility'; id: string; label: string; sceneId: SceneId; description?: string }
export type SceneSnapshot = { id: SceneId; x: number; y: number; nearby?: WorldInteraction | { kind: 'exit'; id: string; label: string; targetScene: SceneId } }

type ExitDefinition = { id: string; label: string; x: number; y: number; targetScene: SceneId; spawn: { x: number; y: number } }
type PointDefinition = { id: string; label: string; x: number; y: number; description: string; kind: 'npc' | 'evidence' | 'facility'; palette?: number }
type NavigationDefinition = { polygon: [number, number][]; obstacles: { x: number; y: number; width: number; height: number }[] }
type SceneDefinition = {
  id: SceneId
  title: string
  subtitle: string
  shared: boolean
  texture: string
  spawn: { x: number; y: number }
  exits: ExitDefinition[]
  points: PointDefinition[]
  navigation: NavigationDefinition
}

const WORLD_SCENES_ZH: Record<SceneId, Pick<SceneDefinition, 'id' | 'title' | 'subtitle' | 'shared' | 'spawn' | 'exits' | 'points'>> = {
  plaza: {
    id: 'plaza', title: '外门广场', subtitle: '共享世界 · 宗门交通枢纽', shared: true, spawn: { x: 800, y: 760 },
    exits: [{ id: 'transit-nexus', label: '万象传送阵', x: 800, y: 515, targetScene: 'plaza', spawn: { x: 800, y: 760 } }],
    points: [
      { id: 'wen-qiu', label: '执事闻秋', x: 635, y: 590, description: '外门任务与宗门事件的发布者。', kind: 'npc', palette: 0x68d8c5 },
      { id: 'plaza-disciple', label: '外门弟子', x: 1150, y: 590, description: '正在复盘今日的 Python 修炼记录。', kind: 'npc', palette: 0x68d8c5 },
      { id: 'daily-board', label: '问道榜', x: 315, y: 535, description: '查看今日修炼、特殊任务与宗门公告。', kind: 'facility' },
    ],
  },
  tavern: {
    id: 'tavern', title: '归鹤酒馆', subtitle: '共享区域 · 委托与情报', shared: true, spawn: { x: 800, y: 820 },
    exits: [{ id: 'tavern-exit', label: '返回外门广场', x: 800, y: 910, targetScene: 'plaza', spawn: { x: 505, y: 705 } }],
    points: [
      { id: 'su-yan', label: '掌柜苏砚', x: 420, y: 580, description: '酒馆掌柜，掌握账本与地下委托。', kind: 'npc', palette: 0xe4b968 },
      { id: 'gu-qinghe', label: '顾青禾', x: 995, y: 570, description: '新入门弟子，似乎目睹过仓库侧门的异动。', kind: 'npc', palette: 0x78c98d },
      { id: 'tavern-guest', label: '行脚客', x: 820, y: 660, description: '他在交易发生时一直坐在靠窗的位置。', kind: 'npc', palette: 0x7798bb },
      { id: 'paper-ledger', label: '残缺账本', x: 1320, y: 560, description: 'T-104 出现两次，登记时间只相差三分钟。', kind: 'evidence' },
      { id: 'back-door', label: '后门脚印', x: 1380, y: 450, description: '脚印沾有仓库银砂，尺寸与掌柜不符。', kind: 'evidence' },
      { id: 'tavern-board', label: '酒馆委托板', x: 530, y: 410, description: '接取随机委托和江湖情报任务。', kind: 'facility' },
    ],
  },
  warehouse: {
    id: 'warehouse', title: '外门仓库', subtitle: '个人实例 · 数据清洗调查', shared: false, spawn: { x: 800, y: 820 },
    exits: [{ id: 'warehouse-exit', label: '返回外门广场', x: 800, y: 910, targetScene: 'plaza', spawn: { x: 245, y: 640 } }],
    points: [
      { id: 'warehouse-guard', label: '仓库守卫', x: 1080, y: 570, description: '守卫愿意提供值守记录，但要求先说明异常值判断依据。', kind: 'npc', palette: 0xa58b68 },
      { id: 'sealed-crate', label: '破损货箱', x: 370, y: 610, description: '货箱重量高出同类四倍，应视为异常样本。', kind: 'evidence' },
      { id: 'spirit-scale', label: '称重灵阵', x: 820, y: 520, description: '午时记录中断，产生了两条缺失值。', kind: 'evidence' },
      { id: 'guard-log', label: '值守记录', x: 1380, y: 535, description: '失踪弟子的签名出现在异常交易之后。', kind: 'evidence' },
      { id: 'warehouse-workbench', label: '清洗推演台', x: 800, y: 455, description: '进入本机项目，处理缺失值与异常金额。', kind: 'facility' },
    ],
  },
  workshop: {
    id: 'workshop', title: '洞府工坊', subtitle: '个人空间 · 本机代码修炼', shared: false, spawn: { x: 800, y: 820 },
    exits: [{ id: 'workshop-exit', label: '返回外门广场', x: 800, y: 910, targetScene: 'plaza', spawn: { x: 1120, y: 310 } }],
    points: [
      { id: 'workshop-disciple', label: '同修弟子', x: 1300, y: 680, description: '正在调试同一份数据项目，可以交流错误定位方法。', kind: 'npc', palette: 0x68d8c5 },
      { id: 'project-workbench', label: '项目推演台', x: 800, y: 590, description: '打开真实本地工作区、测试和费曼验收。', kind: 'facility' },
      { id: 'environment-stone', label: '环境诊断石', x: 425, y: 575, description: '检查 Conda、Python 和 AI 学习依赖。', kind: 'facility' },
      { id: 'checkpoint-shelf', label: '检查点书架', x: 270, y: 535, description: '查看项目检查点与学习履历。', kind: 'evidence' },
    ],
  },
  library: {
    id: 'library', title: '藏经阁', subtitle: '个人实例 · 知识星图与温故', shared: false, spawn: { x: 800, y: 820 },
    exits: [{ id: 'library-exit', label: '返回外门广场', x: 800, y: 910, targetScene: 'plaza', spawn: { x: 390, y: 350 } }],
    points: [
      { id: 'elder-xuan', label: '玄衡长老', x: 1050, y: 710, description: '负责知识验收与宗门公审。', kind: 'npc', palette: 0xa99be2 },
      { id: 'library-disciple', label: '温故弟子', x: 520, y: 720, description: '正在把错题整理成可复述的费曼卡片。', kind: 'npc', palette: 0x68d8c5 },
      { id: 'knowledge-atlas', label: '知识星图', x: 800, y: 665, description: '查看数据、深度学习、大模型和拓展道途。', kind: 'facility' },
      { id: 'mistake-scroll', label: '错题卷宗', x: 190, y: 650, description: '重访错误、提示依赖和费曼讲解。', kind: 'evidence' },
    ],
  },
  council: {
    id: 'council', title: '宗门议事厅', subtitle: '个人实例 · 证据公审与重大选择', shared: false, spawn: { x: 800, y: 820 },
    exits: [{ id: 'council-exit', label: '返回外门广场', x: 800, y: 910, targetScene: 'plaza', spawn: { x: 805, y: 270 } }],
    points: [
      { id: 'elder-xuan', label: '玄衡长老', x: 800, y: 470, description: '要求你讲清模型的错误边界。', kind: 'npc', palette: 0xa99be2 },
      { id: 'lu-jingchen', label: '陆惊尘', x: 1110, y: 575, description: '敌对帮派使者，掌握地下交易样本。', kind: 'npc', palette: 0xd26e6e },
      { id: 'council-guard', label: '议事守卫', x: 500, y: 650, description: '负责核验进入公审的证据是否有来源记录。', kind: 'npc', palette: 0xa58b68 },
      { id: 'public-evidence', label: '公审证据台', x: 800, y: 530, description: '按时间顺序提交证据、代码结果与最终结论。', kind: 'facility' },
      { id: 'old-case', label: '宗门旧档', x: 205, y: 530, description: '三年前的相似案件只使用了准确率。', kind: 'evidence' },
    ],
  },
  duel: {
    id: 'duel', title: '论剑坪', subtitle: '共享区域 · 真人匹配与试炼傀儡', shared: true, spawn: { x: 800, y: 820 },
    exits: [{ id: 'duel-exit', label: '返回外门广场', x: 800, y: 910, targetScene: 'plaza', spawn: { x: 1140, y: 700 } }],
    points: [
      { id: 'duel-guide', label: '论剑引路人', x: 540, y: 590, description: '进入真人匹配，六十秒后由傀儡补位。', kind: 'npc', palette: 0xe2c46c },
      { id: 'duel-spectator', label: '论剑观众', x: 1240, y: 470, description: '正在记录本周常见的代码失误与反例。', kind: 'npc', palette: 0x75a679 },
      { id: 'duel-gate', label: '论剑阵眼', x: 800, y: 500, description: '开启同题代码对决。', kind: 'facility' },
      { id: 'duel-record', label: '战绩石碑', x: 1010, y: 520, description: '查看本周胜负和境界对手。', kind: 'evidence' },
    ],
  },
  weekly: {
    id: 'weekly', title: '周赛秘境', subtitle: '个人实例 · 异步同题竞技', shared: false, spawn: { x: 800, y: 820 },
    exits: [{ id: 'weekly-exit', label: '返回外门广场', x: 800, y: 910, targetScene: 'plaza', spawn: { x: 1335, y: 780 } }],
    points: [
      { id: 'weekly-spectator', label: '周赛记录官', x: 1210, y: 625, description: '负责确认周赛提交的正确性、耗时和复验状态。', kind: 'npc', palette: 0x75a679 },
      { id: 'weekly-scroll', label: '本周同题卷轴', x: 800, y: 570, description: '提交代码后由服务器 Docker 沙箱复验。', kind: 'facility' },
      { id: 'weekly-ranking', label: '灵脉榜', x: 1080, y: 590, description: '查看本周最高成绩、耗时和称号。', kind: 'facility' },
      { id: 'weekly-rules', label: '竞技戒律', x: 450, y: 570, description: '正确性优先，速度只用于同分排序。', kind: 'evidence' },
    ],
  },
}

export const WORLD_SCENES = Object.fromEntries(Object.entries(WORLD_SCENES_ZH).map(([id, scene]) => [id, {
  ...scene,
  title: uiText(scene.title),
  subtitle: uiText(scene.subtitle),
  exits: scene.exits.map((exit) => ({ ...exit, label: uiText(exit.label) })),
  points: scene.points.map((point) => ({ ...point, label: uiText(point.label), description: uiText(point.description) })),
}])) as Record<SceneId, Pick<SceneDefinition, 'id' | 'title' | 'subtitle' | 'shared' | 'spawn' | 'exits' | 'points'>>

const SCENE_NAVIGATION: Record<SceneId, NavigationDefinition> = {
  plaza: { polygon: [[145, 810], [185, 625], [360, 500], [520, 430], [1080, 430], [1290, 520], [1450, 700], [1490, 810]], obstacles: [] },
  tavern: { polygon: [[70, 810], [90, 560], [330, 465], [1420, 465], [1530, 560], [1530, 810]], obstacles: [{ x: 1160, y: 430, width: 380, height: 150 }, { x: 40, y: 390, width: 520, height: 135 }] },
  warehouse: { polygon: [[120, 810], [165, 620], [280, 475], [500, 350], [1100, 350], [1370, 475], [1480, 810]], obstacles: [] },
  workshop: { polygon: [[120, 810], [150, 610], [260, 500], [1340, 500], [1460, 610], [1490, 810]], obstacles: [{ x: 545, y: 410, width: 510, height: 150 }, { x: 1160, y: 455, width: 310, height: 140 }] },
  library: { polygon: [[120, 810], [135, 620], [270, 540], [1330, 540], [1465, 620], [1480, 810]], obstacles: [{ x: 660, y: 455, width: 280, height: 125 }, { x: 1010, y: 430, width: 350, height: 150 }] },
  council: { polygon: [[110, 810], [160, 510], [355, 430], [1245, 430], [1440, 510], [1490, 810]], obstacles: [{ x: 430, y: 390, width: 740, height: 105 }, { x: 20, y: 525, width: 270, height: 270 }, { x: 1310, y: 525, width: 270, height: 270 }] },
  duel: { polygon: [[190, 650], [260, 395], [520, 245], [1080, 245], [1340, 395], [1410, 650], [1260, 835], [340, 835]], obstacles: [] },
  weekly: { polygon: [[245, 810], [305, 635], [500, 520], [1100, 520], [1295, 635], [1355, 810]], obstacles: [{ x: 650, y: 500, width: 300, height: 105 }] },
}

const SCENES: Record<SceneId, SceneDefinition> = {
  plaza: { ...WORLD_SCENES.plaza, texture: 'scene-plaza', navigation: SCENE_NAVIGATION.plaza },
  tavern: { ...WORLD_SCENES.tavern, texture: 'scene-tavern', navigation: SCENE_NAVIGATION.tavern },
  warehouse: { ...WORLD_SCENES.warehouse, texture: 'scene-warehouse', navigation: SCENE_NAVIGATION.warehouse },
  workshop: { ...WORLD_SCENES.workshop, texture: 'scene-workshop', navigation: SCENE_NAVIGATION.workshop },
  library: { ...WORLD_SCENES.library, texture: 'scene-library', navigation: SCENE_NAVIGATION.library },
  council: { ...WORLD_SCENES.council, texture: 'scene-council', navigation: SCENE_NAVIGATION.council },
  duel: { ...WORLD_SCENES.duel, texture: 'scene-duel', navigation: SCENE_NAVIGATION.duel },
  weekly: { ...WORLD_SCENES.weekly, texture: 'scene-weekly', navigation: SCENE_NAVIGATION.weekly },
}

type Props = {
  serverUrl: string
  token: string
  activeScene: SceneId
  paused?: boolean
  onSocket: (socket: Socket) => void
  onInteract: (interaction: WorldInteraction) => void
  onSceneRequest: (scene: SceneId) => void
  onTransitRequest: () => void
  onSceneState?: (snapshot: SceneSnapshot) => void
  onError?: (message: string) => void
}

type InteractionZone = (WorldInteraction & { x: number; y: number; radius: number }) | { kind: 'exit'; id: string; label: string; sceneId: SceneId; targetScene: SceneId; x: number; y: number; radius: number }

export function GameWorld({ serverUrl, token, activeScene, paused = false, onSocket, onInteract, onSceneRequest, onTransitRequest, onSceneState, onError }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const controller = useRef<{ switchScene: (scene: SceneId) => void; setPaused: (value: boolean) => void } | null>(null)
  const activeSceneRef = useRef(activeScene)
  const onSocketRef = useRef(onSocket)
  const onInteractRef = useRef(onInteract)
  const onSceneRequestRef = useRef(onSceneRequest)
  const onTransitRequestRef = useRef(onTransitRequest)
  const onSceneStateRef = useRef(onSceneState)
  useEffect(() => { onSocketRef.current = onSocket }, [onSocket])
  useEffect(() => { onInteractRef.current = onInteract }, [onInteract])
  useEffect(() => { onSceneRequestRef.current = onSceneRequest }, [onSceneRequest])
  useEffect(() => { onTransitRequestRef.current = onTransitRequest }, [onTransitRequest])
  useEffect(() => { onSceneStateRef.current = onSceneState }, [onSceneState])
  useEffect(() => { activeSceneRef.current = activeScene; controller.current?.switchScene(activeScene) }, [activeScene])
  useEffect(() => { controller.current?.setPaused(paused) }, [paused])

  useEffect(() => {
    if (!root.current) return
    const host = document.createElement('div')
    host.className = 'phaser-host'
    root.current.replaceChildren(host)
    const socket = io(serverUrl, { auth: { token, locale: currentLocale() }, transports: ['websocket'] })
    onSocketRef.current(socket)
    socket.on('connect_error', (error) => {
      if (/auth|token|jwt|unauthor/i.test(error.message)) onError?.(uiText('登录会话已失效，请退出后重新登录。'))
    })

    class WorldScene extends Phaser.Scene {
      private player!: Phaser.GameObjects.Container
      private peers = new Map<string, Phaser.GameObjects.Container>()
      private sceneObjects: Phaser.GameObjects.GameObject[] = []
      private sceneCultivators: Phaser.GameObjects.Container[] = []
      private zones: InteractionZone[] = []
      private currentSceneId = activeSceneRef.current
      private lastSent = 0
      private lastSnapshot = 0
      private isPaused = paused
      private moving = false
      private moveTarget?: { x: number; y: number; zone?: InteractionZone; path: { x: number; y: number }[]; index: number }
      private lastPointerActivation?: { id: string; at: number }
      private destinationMarker?: Phaser.GameObjects.Arc
      private interactionVisuals = new Map<string, Phaser.GameObjects.Container>()
      constructor() { super('world') }
      preload() {
        this.load.image('scene-plaza', plazaArt)
        this.load.image('scene-tavern', tavernArt)
        this.load.image('scene-warehouse', warehouseArt)
        this.load.image('scene-workshop', workshopArt)
        this.load.image('scene-library', libraryArt)
        this.load.image('scene-council', councilArt)
        this.load.image('scene-duel', duelArt)
        this.load.image('scene-weekly', weeklyArt)
        this.load.image('player-idle', playerIdleArt)
        this.load.image('player-walk-a', playerIdleArt)
        this.load.image('player-walk-b', playerIdleArt)
        CHARACTER_TEXTURES.forEach(([texture, art]) => this.load.image(texture, art))
      }
      create() {
        this.player = this.makeCultivator(800, 760, uiText('我'), 0xe7c66f, true).setDepth(80)
        this.renderScene(this.currentSceneId)
        controller.current = { switchScene: (scene) => this.renderScene(scene), setPaused: (value) => { this.isPaused = value } }
        this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
          if (this.isPaused) return
          const target = this.zones.find((zone) => Phaser.Math.Distance.Between(pointer.worldX, pointer.worldY, zone.x, zone.y) < Math.max(zone.radius, 112))
          if (target) this.activateZone(target.id)
          else this.moveToPoint(pointer.worldX, pointer.worldY)
        })
        socket.on('world:ready', ({ self, players }: { self: WorldPlayer; players: WorldPlayer[] }) => {
          if (this.currentSceneId === 'plaza') this.player.setPosition(self.x, self.y)
          players.forEach((peer) => this.addPeer(peer))
        })
        socket.on('world:joined', (peer: WorldPlayer) => this.addPeer(peer))
        socket.on('world:moved', ({ id, x, y }: { id: string; x: number; y: number }) => this.peers.get(id)?.setPosition(x, y))
        socket.on('world:scene', ({ id, sceneId }: { id: string; sceneId: SceneId }) => {
          const peer = this.peers.get(id)
          if (!peer) return
          peer.setData('sceneId', sceneId)
          peer.setVisible(SCENES[this.currentSceneId].shared && sceneId === this.currentSceneId)
        })
        socket.on('world:left', (id: string) => { this.peers.get(id)?.destroy(); this.peers.delete(id) })
      }
      renderScene(sceneId: SceneId) {
        const definition = SCENES[sceneId]
        this.currentSceneId = sceneId
        this.sceneObjects.forEach((object) => object.destroy())
        this.sceneObjects = []
        this.sceneCultivators = []
        this.zones = []
        this.interactionVisuals.clear()
        this.moveTarget = undefined
        this.destinationMarker?.destroy()
        this.destinationMarker = undefined
        const items: Phaser.GameObjects.GameObject[] = []
        const image = this.add.image(800, 450, definition.texture).setDepth(0)
        const source = image.texture.getSourceImage() as HTMLImageElement
        image.setScale(Math.max(1600 / source.width, 900 / source.height))
        items.push(image)
        const veil = this.add.rectangle(800, 450, 1600, 900, 0x020a0f, sceneId === 'plaza' ? .09 : .2).setDepth(1)
        items.push(veil)
        definition.exits.forEach((exit) => {
          const trigger = (pointer?: Phaser.Input.Pointer) => { pointer?.event?.stopPropagation?.(); this.activateZone(exit.id) }
          const y = Math.min(exit.y, 810)
          const outer = this.add.ellipse(0, 0, sceneId === 'plaza' ? 168 : 112, sceneId === 'plaza' ? 58 : 42, 0x63ddca, .035).setStrokeStyle(2, 0x63ddca, .55)
          const inner = this.add.ellipse(0, 0, sceneId === 'plaza' ? 116 : 74, sceneId === 'plaza' ? 38 : 28, 0xe7c66f, .025).setStrokeStyle(1, 0xe7c66f, .7)
          const glyph = this.add.text(0, -2, '◇', { fontFamily: 'Georgia, serif', fontSize: sceneId === 'plaza' ? '23px' : '17px', color: '#8ff2df' }).setOrigin(.5)
          const label = this.add.text(0, 45, exit.label, { fontFamily: 'Microsoft YaHei', fontSize: '12px', fontStyle: 'bold', color: '#9ff4e5', backgroundColor: '#051018eb', stroke: '#02070a', strokeThickness: 3, padding: { x: 8, y: 4 } }).setOrigin(.5).setAlpha(.82)
          const portal = this.add.container(exit.x, y, [outer, inner, glyph, label]).setDepth(25 + y / 10)
          portal.setInteractive(new Phaser.Geom.Ellipse(0, 0, sceneId === 'plaza' ? 190 : 140, 100), Phaser.Geom.Ellipse.Contains, true).on('pointerdown', trigger)
          if (portal.input) portal.input.cursor = 'pointer'
          portal.setData('label', label)
          portal.setData('idleLabelAlpha', .82)
          this.tweens.add({ targets: inner, scaleX: 1.12, scaleY: 1.12, alpha: .16, yoyo: true, repeat: -1, duration: 1500 })
          items.push(portal)
          this.interactionVisuals.set(exit.id, portal)
          this.zones.push({ kind: 'exit', id: exit.id, label: exit.label, sceneId, targetScene: exit.targetScene, x: exit.x, y, radius: sceneId === 'plaza' ? 105 : 82 })
        })
        definition.points.forEach((point) => {
          if (point.kind === 'npc') {
            const npc = this.makeCultivator(point.x, point.y, point.label, point.palette || 0x68d8c5, false, point.id)
            const scale = .92 + ((point.y - 150) / 665) * .22
            npc.setScale(scale).setDepth(40 + point.y / 10)
            npc.setInteractive(new Phaser.Geom.Rectangle(-86, -154, 172, 226), Phaser.Geom.Rectangle.Contains, true).on('pointerdown', (pointer: Phaser.Input.Pointer) => { pointer.event?.stopPropagation?.(); this.activateZone(point.id) })
            if (npc.input) npc.input.cursor = 'pointer'
            items.push(npc)
            this.sceneCultivators.push(npc)
            this.interactionVisuals.set(point.id, npc)
          } else {
            const marker = this.makeWorldMarker(point)
            items.push(marker)
          }
          this.zones.push({ kind: point.kind, id: point.id, label: point.label, description: point.description, sceneId, x: point.x, y: point.y, radius: point.kind === 'npc' ? 108 : 76 })
        })
        this.sceneObjects = items
        const destination = definition.spawn
        this.player.setPosition(destination.x, Math.min(destination.y, 805)).setVisible(true)
        this.player.setDepth(80)
        this.peers.forEach((peer) => peer.setVisible(definition.shared && peer.getData('sceneId') === sceneId).setDepth(70))
        socket.emit('world:scene', { sceneId })
        const curtain = this.add.rectangle(800, 450, 1600, 900, 0x02070b, 1).setDepth(200)
        this.tweens.add({ targets: curtain, alpha: 0, duration: 430, ease: 'Sine.easeOut', onComplete: () => curtain.destroy() })
        onSceneStateRef.current?.({ id: sceneId, x: this.player.x, y: this.player.y })
      }
      makeWorldMarker(point: PointDefinition) {
        const accent = point.kind === 'evidence' ? 0xe7c66f : 0x63ddca
        const glint = this.add.circle(0, 0, 5, accent, .72)
        const plate = this.add.rectangle(0, 0, 18, 24, 0x07161d, .82).setStrokeStyle(1, accent, .55)
        const rune = this.add.text(0, 0, point.kind === 'evidence' ? uiText('证') : uiText('阵'), { fontFamily: 'STKaiti, KaiTi, serif', fontSize: '13px', color: point.kind === 'evidence' ? '#f0d17b' : '#7ce4d3' }).setOrigin(.5)
        const label = this.add.text(0, 36, point.label, { fontFamily: 'Microsoft YaHei', fontSize: '12px', fontStyle: 'bold', color: point.kind === 'evidence' ? '#ffe7a3' : '#9ff4e5', backgroundColor: '#051018eb', stroke: '#02070a', strokeThickness: 3, padding: { x: 8, y: 4 } }).setOrigin(.5).setAlpha(.78)
        const container = this.add.container(point.x, point.y, [glint, plate, rune, label]).setDepth(24 + point.y / 10)
        container.setInteractive(new Phaser.Geom.Rectangle(-72, -66, 144, 132), Phaser.Geom.Rectangle.Contains, true).on('pointerdown', (pointer: Phaser.Input.Pointer) => { pointer.event?.stopPropagation?.(); this.activateZone(point.id) })
        if (container.input) container.input.cursor = 'pointer'
        container.setData('label', label)
        container.setData('idleLabelAlpha', .78)
        this.interactionVisuals.set(point.id, container)
        this.tweens.add({ targets: glint, scale: 2.2, alpha: .08, yoyo: true, repeat: -1, duration: 1100 })
        return container
      }
      makeCultivator(x: number, y: number, name: string, color: number, player: boolean, roleId = '') {
        const texture = player || !roleId ? 'player-idle' : characterTexture(roleId)
        if (texture && this.textures.exists(texture)) {
          const shadow = this.add.ellipse(0, 34, 74, 22, 0x000000, .48)
          const sprite = this.add.image(0, 18, texture).setDisplaySize(108, 162).setOrigin(.5, 1)
          const label = this.add.text(0, 55, name, { fontFamily: 'Microsoft YaHei', fontSize: '13px', fontStyle: 'bold', color: player ? '#ffe08a' : '#ffe7a3', backgroundColor: '#051018eb', stroke: '#02070a', strokeThickness: 3, padding: { x: 8, y: 4 } }).setOrigin(.5).setAlpha(player ? 1 : .82)
          const container = this.add.container(x, y, [shadow, sprite, label])
          container.setData('motion', { kind: 'sprite', sprite, phase: Math.random() * Math.PI * 2, player, lastFrame: '' })
          container.setData('label', label)
          container.setData('idleLabelAlpha', player ? 1 : .82)
          return container
        }
        const shadow = this.add.ellipse(0, 22, 40, 14, 0x000000, .42)
        const leftLeg = this.add.rectangle(-7, 15, 8, 22, 0x17242b).setOrigin(.5, 0)
        const rightLeg = this.add.rectangle(7, 15, 8, 22, 0x17242b).setOrigin(.5, 0)
        const robe = this.add.polygon(0, 5, [-22, 25, -14, -20, 0, -31, 14, -20, 22, 25, 0, 37], color, 1).setStrokeStyle(2, 0x081117, .9)
        const sash = this.add.rectangle(0, 8, 31, 6, player ? 0xe7c66f : 0xd8eadf).setStrokeStyle(1, 0x081117)
        const leftArm = this.add.rectangle(-18, -1, 7, 28, color).setStrokeStyle(1, 0x081117).setAngle(15)
        const rightArm = this.add.rectangle(18, -1, 7, 28, color).setStrokeStyle(1, 0x081117).setAngle(-15)
        const neck = this.add.rectangle(0, -25, 10, 8, 0xd9b994)
        const head = this.add.circle(0, -39, 13, 0xe0bd98).setStrokeStyle(2, 0x081117)
        const hair = this.add.arc(0, -43, 14, 180, 360, false, player ? 0x1b2730 : 0x111a20)
        const bun = this.add.circle(0, -56, 6, player ? 0x1b2730 : 0x111a20)
        const eyeL = this.add.circle(-4, -39, 1.2, 0x172027)
        const eyeR = this.add.circle(4, -39, 1.2, 0x172027)
        const label = this.add.text(0, 60, name, { fontFamily: 'Microsoft YaHei', fontSize: '13px', fontStyle: 'bold', color: player ? '#ffe08a' : '#ffe7a3', backgroundColor: '#051018eb', stroke: '#02070a', strokeThickness: 3, padding: { x: 8, y: 4 } }).setOrigin(.5).setAlpha(player ? 1 : .82)
        const container = this.add.container(x, y, [shadow, leftLeg, rightLeg, leftArm, rightArm, robe, sash, neck, head, hair, bun, eyeL, eyeR, label])
        container.setData('motion', { kind: 'vector', robe, leftArm, rightArm, leftLeg, rightLeg, phase: Math.random() * Math.PI * 2 })
        container.setData('label', label)
        container.setData('idleLabelAlpha', player ? 1 : .82)
        return container
      }
      addPeer(peer: WorldPlayer) {
        if (this.peers.has(peer.id)) return
        const avatar = this.makeCultivator(peer.x, peer.y, peer.name, 0x63ddca, false).setVisible(SCENES[this.currentSceneId].shared && (peer.sceneId || 'plaza') === this.currentSceneId)
        avatar.setData('sceneId', peer.sceneId || 'plaza')
        this.peers.set(peer.id, avatar)
      }
      activate(zone: InteractionZone) {
        if (zone.kind === 'exit') return onTransitRequestRef.current()
        onInteractRef.current({ kind: zone.kind, id: zone.id, label: zone.label, sceneId: zone.sceneId, description: zone.description })
      }
      isWalkable(x: number, y: number) {
        const navigation = SCENES[this.currentSceneId].navigation
        const polygon = new Phaser.Geom.Polygon(navigation.polygon.map(([px, py]) => ({ x: px, y: py })))
        const samples = [[x, y], [x - 17, y], [x + 17, y], [x, y - 8]]
        return samples.every(([sampleX, sampleY]) => Phaser.Geom.Polygon.Contains(polygon, sampleX, sampleY)
          && navigation.obstacles.every((obstacle) => sampleX < obstacle.x - 17 || sampleX > obstacle.x + obstacle.width + 17 || sampleY < obstacle.y - 12 || sampleY > obstacle.y + obstacle.height + 17))
      }
      segmentIsWalkable(from: { x: number; y: number }, to: { x: number; y: number }) {
        const distance = Phaser.Math.Distance.Between(from.x, from.y, to.x, to.y)
        const steps = Math.max(1, Math.ceil(distance / 18))
        for (let index = 0; index <= steps; index += 1) {
          const ratio = index / steps
          if (!this.isWalkable(Phaser.Math.Linear(from.x, to.x, ratio), Phaser.Math.Linear(from.y, to.y, ratio))) return false
        }
        return true
      }
      planRoute(destination: { x: number; y: number }, stopRadius = 0) {
        const approaches = stopRadius > 0
          ? Array.from({ length: 24 }, (_, index) => {
            const angle = index / 24 * Math.PI * 2
            return { x: destination.x + Math.cos(angle) * stopRadius, y: destination.y + Math.sin(angle) * stopRadius }
          }).filter((point) => this.isWalkable(point.x, point.y))
          : this.isWalkable(destination.x, destination.y) ? [destination] : []
        if (!approaches.length) return []
        const corners = SCENES[this.currentSceneId].navigation.obstacles.flatMap((obstacle) => [
          { x: obstacle.x - 28, y: obstacle.y - 24 },
          { x: obstacle.x + obstacle.width + 28, y: obstacle.y - 24 },
          { x: obstacle.x - 28, y: obstacle.y + obstacle.height + 28 },
          { x: obstacle.x + obstacle.width + 28, y: obstacle.y + obstacle.height + 28 },
        ]).filter((point) => this.isWalkable(point.x, point.y))
        const nodes = [{ x: this.player.x, y: this.player.y }, ...approaches, ...corners]
        const distance = nodes.map(() => Number.POSITIVE_INFINITY)
        const previous = nodes.map(() => -1)
        const visited = nodes.map(() => false)
        distance[0] = 0
        for (let pass = 0; pass < nodes.length; pass += 1) {
          let current = -1
          for (let index = 0; index < nodes.length; index += 1) if (!visited[index] && (current < 0 || distance[index] < distance[current])) current = index
          if (current < 0 || !Number.isFinite(distance[current])) break
          visited[current] = true
          for (let next = 1; next < nodes.length; next += 1) {
            if (visited[next] || !this.segmentIsWalkable(nodes[current], nodes[next])) continue
            const candidate = distance[current] + Phaser.Math.Distance.Between(nodes[current].x, nodes[current].y, nodes[next].x, nodes[next].y)
            if (candidate < distance[next]) { distance[next] = candidate; previous[next] = current }
          }
        }
        let goal = approaches.map((_, index) => index + 1).filter((index) => Number.isFinite(distance[index])).sort((a, b) => distance[a] - distance[b])[0]
        if (goal === undefined) return []
        const path: { x: number; y: number }[] = []
        while (goal > 0) { path.unshift(nodes[goal]); goal = previous[goal] }
        return path
      }
      movePlayerBy(deltaX: number, deltaY: number) {
        const candidates = [
          { x: this.player.x + deltaX, y: this.player.y + deltaY },
          { x: this.player.x + deltaX, y: this.player.y },
          { x: this.player.x, y: this.player.y + deltaY },
        ]
        const next = candidates.find((candidate) => this.isWalkable(candidate.x, candidate.y))
        if (!next) return false
        this.player.setPosition(next.x, next.y)
        return true
      }
      moveToPoint(x: number, y: number) {
        if (Phaser.Math.Distance.Between(this.player.x, this.player.y, x, y) < 12) return
        const path = this.planRoute({ x, y })
        if (!path.length) return
        this.moveTarget = { x, y, path, index: 0 }
        this.destinationMarker?.destroy()
        this.destinationMarker = this.add.circle(x, y, 20, 0x63ddca, .08).setStrokeStyle(2, 0x63ddca, .85).setDepth(76)
        this.tweens.add({ targets: this.destinationMarker, scale: 1.35, alpha: .18, duration: 620, yoyo: true, repeat: -1 })
      }
      activateZone(id: string) {
        const target = this.zones.find((zone) => zone.id === id)
        if (!target) return
        const now = performance.now()
        if (this.lastPointerActivation && this.lastPointerActivation.id === id && now - this.lastPointerActivation.at < 80) return
        this.lastPointerActivation = { id, at: now }
        if (target.kind === 'exit' && target.id === 'transit-nexus') {
          this.moveTarget = undefined
          this.destinationMarker?.destroy()
          this.destinationMarker = undefined
          this.activate(target)
          return
        }
        if (Phaser.Math.Distance.Between(this.player.x, this.player.y, target.x, target.y) > Math.max(target.radius, 110)) {
          const path = this.planRoute(target, Math.max(target.radius, 100))
          if (!path.length) return
          this.moveTarget = { x: target.x, y: target.y, zone: target, path, index: 0 }
          this.destinationMarker?.destroy()
          this.destinationMarker = this.add.circle(target.x, target.y, target.kind === 'npc' ? 55 : 42, target.kind === 'exit' ? 0xe7c66f : 0x63ddca, .05).setStrokeStyle(2, target.kind === 'exit' ? 0xe7c66f : 0x63ddca, .9).setDepth(76)
          this.tweens.add({ targets: this.destinationMarker, scale: 1.22, alpha: .22, duration: 620, yoyo: true, repeat: -1 })
          return
        }
        this.destinationMarker?.destroy()
        this.destinationMarker = undefined
        this.activate(target)
      }
      animateCultivator(container: Phaser.GameObjects.Container, time: number, moving: boolean) {
        const motion = container.getData('motion') as { kind: 'sprite'; sprite: Phaser.GameObjects.Image; phase: number; player: boolean; lastFrame: string } | { kind: 'vector'; robe: Phaser.GameObjects.Polygon; leftArm: Phaser.GameObjects.Rectangle; rightArm: Phaser.GameObjects.Rectangle; leftLeg: Phaser.GameObjects.Rectangle; rightLeg: Phaser.GameObjects.Rectangle; phase: number } | undefined
        if (!motion) return
        const wave = Math.sin(time / (moving ? 105 : 420) + motion.phase)
        if (motion.kind === 'sprite') {
          motion.sprite.y = 18 + wave * (moving ? 2.4 : 1.1)
          motion.sprite.angle = wave * (moving ? 1.7 : .45)
          if (motion.player) {
            const frame = moving ? (Math.floor(time / 170) % 2 ? 'player-walk-a' : 'player-walk-b') : 'player-idle'
            if (frame !== motion.lastFrame) { motion.sprite.setTexture(frame); motion.lastFrame = frame }
          }
          return
        }
        motion.robe.y = wave * (moving ? 1.8 : .7)
        motion.leftArm.angle = 15 + wave * (moving ? 11 : 2)
        motion.rightArm.angle = -15 - wave * (moving ? 11 : 2)
        motion.leftLeg.y = moving ? Math.max(0, wave * 2) : 0
        motion.rightLeg.y = moving ? Math.max(0, -wave * 2) : 0
      }
      setFacing(container: Phaser.GameObjects.Container, left: boolean) {
        const motion = container.getData('motion') as { kind?: string; sprite?: Phaser.GameObjects.Image } | undefined
        if (motion?.kind === 'sprite' && motion.sprite) motion.sprite.setFlipX(left)
        else container.scaleX = left ? -1 : 1
      }
      update(time: number) {
        this.peers.forEach((peer) => this.animateCultivator(peer, time, false))
        this.sceneCultivators.forEach((cultivator) => this.animateCultivator(cultivator, time, false))
        if (!this.player) return
        if (this.isPaused) { this.animateCultivator(this.player, time, false); return }
        const speed = 190
        this.moving = false
        if (this.moveTarget) {
          const targetDistance = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.moveTarget.x, this.moveTarget.y)
          const stopDistance = this.moveTarget.zone ? Math.max(this.moveTarget.zone.radius, 110) : 10
          if (targetDistance <= stopDistance) {
            const target = this.moveTarget.zone
            this.moveTarget = undefined
            this.destinationMarker?.destroy()
            this.destinationMarker = undefined
            this.moving = false
            if (target) this.activate(target)
          } else {
              const waypoint = this.moveTarget.path[this.moveTarget.index]
              if (!waypoint) {
                this.moveTarget = undefined
              } else {
                const waypointDistance = Phaser.Math.Distance.Between(this.player.x, this.player.y, waypoint.x, waypoint.y)
                if (waypointDistance < 9) {
                  const isFinalWaypoint = this.moveTarget.index === this.moveTarget.path.length - 1
                  const target = this.moveTarget.zone
                  if (isFinalWaypoint && target) {
                    this.moveTarget = undefined
                    this.destinationMarker?.destroy()
                    this.destinationMarker = undefined
                    this.activate(target)
                  } else {
                    this.moveTarget.index += 1
                  }
                }
                else {
                  const angle = Phaser.Math.Angle.Between(this.player.x, this.player.y, waypoint.x, waypoint.y)
                const moved = this.movePlayerBy(Math.cos(angle) * speed / 60, Math.sin(angle) * speed / 60)
                if (!moved) {
                  this.moveTarget = undefined
                } else {
                  this.setFacing(this.player, Math.cos(angle) < 0)
                  this.moving = true
                }
              }
            }
          }
        }
        this.animateCultivator(this.player, time, this.moving)
        const nearby = this.zones.find((zone) => Phaser.Math.Distance.Between(this.player.x, this.player.y, zone.x, zone.y) < Math.max(zone.radius, 110))
        this.interactionVisuals.forEach((visual, id) => {
          const zone = this.zones.find((item) => item.id === id)
          const label = visual.getData('label') as Phaser.GameObjects.Text | undefined
          if (zone && label) label.setAlpha(Phaser.Math.Distance.Between(this.player.x, this.player.y, zone.x, zone.y) < 230 ? 1 : (visual.getData('idleLabelAlpha') as number | undefined) ?? .18)
        })
        const spatialScale = .98 + ((this.player.y - 150) / 665) * .18
        this.player.setScale(spatialScale).setDepth(40 + this.player.y / 10)
        this.peers.forEach((peer) => { const scale = .92 + ((peer.y - 150) / 665) * .22; peer.setScale(scale).setDepth(38 + peer.y / 10) })
        if (this.currentSceneId === 'plaza' && this.moving && time - this.lastSent > 140) { socket.emit('world:move', { x: this.player.x, y: this.player.y }); this.lastSent = time }
        if (time - this.lastSnapshot > 180) {
          onSceneStateRef.current?.({ id: this.currentSceneId, x: this.player.x, y: this.player.y, nearby })
          this.lastSnapshot = time
        }
      }
    }

    let game: Phaser.Game
    try {
      game = new Phaser.Game({ type: Phaser.CANVAS, parent: host, width: 1600, height: 900, backgroundColor: '#041018', scene: WorldScene, input: { keyboard: false }, render: { antialias: true, roundPixels: true }, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH } })
    } catch {
      host.textContent = uiText('场景引擎启动失败，请退出登录后重新进入。')
      onError?.(uiText('场景引擎启动失败，请退出后重新进入。'))
      return () => socket.disconnect()
    }
    return () => { controller.current = null; socket.disconnect(); game.destroy(true); host.remove() }
  }, [serverUrl, token])

  return <div className="world-canvas" ref={root} />
}
