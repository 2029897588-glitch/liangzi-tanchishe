import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, Dimensions, SafeAreaView, Platform, PanResponder, Image, TouchableOpacity, ScrollView } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Audio } from 'expo-av';

const { width, height } = Dimensions.get('window');

const MAP_SIZE = 4000;
const INITIAL_LENGTH = 8;
const BASE_SPEED = 4.0; // Slower overall initial speed
const SEGMENT_SPACING = 35; 

const FOOD_TYPES = [
  { typeId: 'dabing', emoji: '🌯', score: 10, grow: 1, audioFile: require('./assets/audio/food_roll.mp3') },
  { typeId: 'menzi', emoji: '🧆', score: 12, grow: 2, audioFile: require('./assets/audio/food_jelly.mp3') },
  { typeId: 'jiaozi', emoji: '🥟', score: 15, grow: 2, audioFile: require('./assets/audio/food_dumpling.mp3') },
  { typeId: 'zhujiao', emoji: '🍛', score: 20, grow: 3, audioFile: require('./assets/audio/food_rice.mp3') },
  { typeId: 'mantou', emoji: '🍞', score: 10, grow: 1, audioFile: require('./assets/audio/food_bun.mp3') },
  { typeId: 'daguocai', emoji: '🥘', score: 18, grow: 2, audioFile: require('./assets/audio/food_stew.mp3') },
  { typeId: 'banmian', emoji: '🍜', score: 15, grow: 2, audioFile: require('./assets/audio/food_noodle.mp3') },
];
const RANDOM_SFX = [
  { id: 'sfx_zaizhengdian', audioFile: require('./assets/audio/sfx_more.mp3') },
  { id: 'sfx_zhujiao', audioFile: require('./assets/audio/sfx_pig.mp3') },
  { id: 'sfx_jiuaichi', audioFile: require('./assets/audio/sfx_love.mp3') },
];
const POISON = { typeId: '', emoji: '🥗', score: -20, grow: -3 };
const CORPSE_FOOD = { emoji: '🍖', score: 50, grow: 3 };

const triggerHaptic = (type: 'light' | 'medium' | 'success' | 'error') => {
  if (Platform.OS === 'web') return;
  try {
    if (type === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (type === 'medium') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (type === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (type === 'error') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  } catch (e) {}
};

// Scale reaches ~5 at 100k score, ~13 at 300k score for massive screen-filling
const getScale = (score: number) => Math.min(15, 1 + (Math.max(0, score) / 25000));
// Speed starts at 4.0 and drops to a crawling 0.8 at massive late-game sizes


const SHOP_SKINS = [
  { id: 'default', name: '经典良子', cost: 0, type: 'image' },
  { id: 'golden', name: '土豪金良子', cost: 10000, type: 'color', color: '#FFD700', headEmoji: '👑' },
  { id: 'ghost', name: '幽灵良子', cost: 30000, type: 'color', color: 'rgba(255,255,255,0.7)', headEmoji: '👻' },
  { id: 'devil', name: '恶魔良子', cost: 80000, type: 'color', color: '#800080', headEmoji: '😈' },
  { id: 'alien', name: '外星良子', cost: 150000, type: 'color', color: '#00FF00', headEmoji: '👽' },
];

const UPGRADE_TYPES = [
  { id: 'speed', name: '基础移速', desc: '跑得更快，赢在起跑线', maxLevel: 5, baseCost: 2000, costMultiplier: 1.5 },
  { id: 'growth', name: '消化吸收', desc: '高卡路里吸收率，长得快', maxLevel: 10, baseCost: 3000, costMultiplier: 1.8 },
  { id: 'length', name: '出生体长', desc: '开局自带更长体型', maxLevel: 5, baseCost: 1500, costMultiplier: 1.5 },
  { id: 'turn', name: '灵活转向', desc: '急转弯更容易反杀', maxLevel: 5, baseCost: 2500, costMultiplier: 1.5 },
];

const getSpeed = (score: number, isPlayer: boolean = false, playerUpgrades: any = null) => {
  const base = (isPlayer && playerUpgrades) ? BASE_SPEED + playerUpgrades.speed * 0.5 : BASE_SPEED;
  return Math.max(0.8, base - (Math.max(0, score) / 25000));
};

interface Snake {
  id: string;
  isBot: boolean;
  head: { x: number; y: number; angle: number };
  hx: Float32Array;
  hy: Float32Array;
  ha: Float32Array;
  hHead: number;
  hLen: number;
  targetAngle: number;
  length: number;
  score: number;
  isDead: boolean;
}

const MAX_HISTORY = 12000;
const MAX_FOODS = 5000;
const GRID_SIZE = 200;
const GRID_COLS = Math.ceil(MAP_SIZE / GRID_SIZE);

interface Food {
  id: string;
  active: boolean;
  x: number;
  y: number;
  typeId: string;
  emoji: string;
  score: number;
  grow: number;
  size: number;
  isCorpse: boolean;
  gridIdx: number;
}

// ==========================================
// Main App Component
// ==========================================
export default function App() {
  const [screen, setScreen] = useState<'menu' | 'game'>('menu');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [highScores, setHighScores] = useState<number[]>([]);
  const [cumulativeScore, setCumulativeScore] = useState<number>(0);
  const [bgmLoaded, setBgmLoaded] = useState(false);

  const [unlockedSkins, setUnlockedSkins] = useState<string[]>(['default']);
  const [currentSkin, setCurrentSkin] = useState<string>('default');
  const [upgrades, setUpgrades] = useState({ speed: 0, growth: 0, length: 0, turn: 0 });
  
  const soundObjectsRef = useRef<{ [key: string]: Audio.Sound }>({});
  const menuBgmRef = useRef<Audio.Sound | null>(null);
  const gameBgmRef = useRef<Audio.Sound | null>(null);

  useEffect(() => {
    Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: false });
    const loadSounds = async () => {
      const sounds: { [key: string]: Audio.Sound } = {};
      for (const food of FOOD_TYPES) {
        const { sound } = await Audio.Sound.createAsync(food.audioFile);
        sounds[food.typeId] = sound;
      }
      for (const sfx of RANDOM_SFX) {
        const { sound } = await Audio.Sound.createAsync(sfx.audioFile);
        sounds[sfx.id] = sound;
      }
      soundObjectsRef.current = sounds;
      const { sound: menuBgm } = await Audio.Sound.createAsync(require('./assets/audio/bgm_menu.mp3'), { isLooping: true });
      const { sound: gameBgm } = await Audio.Sound.createAsync(require('./assets/audio/bgm_game.mp3'), { isLooping: true });
      menuBgmRef.current = menuBgm;
      gameBgmRef.current = gameBgm;
      setBgmLoaded(true);
    };
    loadSounds();
    return () => {
      Object.values(soundObjectsRef.current).forEach(sound => sound.unloadAsync());
      menuBgmRef.current?.unloadAsync();
      gameBgmRef.current?.unloadAsync();
    };
  }, []);

  useEffect(() => {
    const manageBGM = async () => {
      if (!bgmLoaded || !menuBgmRef.current || !gameBgmRef.current) return;
      if (!soundEnabled) {
        await menuBgmRef.current.pauseAsync();
        await gameBgmRef.current.pauseAsync();
        return;
      }
      if (screen === 'menu') {
        await gameBgmRef.current.pauseAsync();
        await menuBgmRef.current.setVolumeAsync(volume * 1.0);
        await menuBgmRef.current.playAsync();
      } else if (screen === 'game') {
        await menuBgmRef.current.pauseAsync();
        await gameBgmRef.current.setVolumeAsync(volume * 0.35);
        await gameBgmRef.current.playAsync();
      }
    };
    manageBGM();
  }, [screen, soundEnabled, volume, bgmLoaded]);

  const handleGameOverScore = (score: number) => {
    const finalScore = Math.max(0, score);
    setHighScores(prev => [...prev, finalScore].sort((a, b) => b - a).slice(0, 5));
    setCumulativeScore(prev => prev + finalScore);
  };

  return (
    <View style={styles.appContainer}>
      {screen === 'menu' && (
        <MainMenu 
          onStart={() => setScreen('game')}
          soundEnabled={soundEnabled} setSoundEnabled={setSoundEnabled}
          volume={volume} setVolume={setVolume}
          highScores={highScores}
          cumulativeScore={cumulativeScore} setCumulativeScore={setCumulativeScore}
          unlockedSkins={unlockedSkins} setUnlockedSkins={setUnlockedSkins}
          currentSkin={currentSkin} setCurrentSkin={setCurrentSkin}
          upgrades={upgrades} setUpgrades={setUpgrades}
        />
      )}
      {screen === 'game' && (
        <GameEngine 
          soundObjectsRef={soundObjectsRef} soundEnabled={soundEnabled} volume={volume}
          onExit={() => setScreen('menu')} onGameOverScore={handleGameOverScore}
          currentSkin={currentSkin} upgrades={upgrades}
        />
      )}
    </View>
  );
}

// ==========================================
// Main Menu Component
// ==========================================
const MainMenu = ({ onStart, soundEnabled, setSoundEnabled, volume, setVolume, highScores, cumulativeScore, setCumulativeScore, unlockedSkins, setUnlockedSkins, currentSkin, setCurrentSkin, upgrades, setUpgrades }: any) => {
  const [showShop, setShowShop] = useState(false);

  const buySkin = (skin: any) => {
    if (unlockedSkins.includes(skin.id)) {
      setCurrentSkin(skin.id);
    } else if (cumulativeScore >= skin.cost) {
      setCumulativeScore(cumulativeScore - skin.cost);
      setUnlockedSkins([...unlockedSkins, skin.id]);
      setCurrentSkin(skin.id);
      triggerHaptic('success');
    } else {
      triggerHaptic('error');
    }
  };

  const buyUpgrade = (upgrade: any) => {
    const currentLevel = upgrades[upgrade.id];
    if (currentLevel >= upgrade.maxLevel) return;
    const cost = Math.floor(upgrade.baseCost * Math.pow(upgrade.costMultiplier, currentLevel));
    if (cumulativeScore >= cost) {
      setCumulativeScore(cumulativeScore - cost);
      setUpgrades({ ...upgrades, [upgrade.id]: currentLevel + 1 });
      triggerHaptic('success');
    } else {
      triggerHaptic('error');
    }
  };

  if (showShop) {
    return (
      <SafeAreaView style={styles.menuContainer}>
        <ScrollView contentContainerStyle={styles.menuBoxScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.shopHeader}>
            <TouchableOpacity onPress={() => setShowShop(false)} style={styles.backBtn}><Text style={styles.backBtnText}>返回</Text></TouchableOpacity>
            <Text style={styles.menuTitle}>卡路里商城</Text>
            <View style={{width: 50}} />
          </View>

          <View style={styles.cumulativeBox}>
             <Text style={styles.cumulativeTitle}>🔥 当前剩余卡路里 🔥</Text>
             <Text style={styles.cumulativeValue}>{cumulativeScore.toLocaleString()} <Text style={styles.cumulativeUnit}>kcal</Text></Text>
          </View>

          <Text style={styles.sectionTitle}>👕 皮肤幻化</Text>
          <View style={styles.skinsGrid}>
            {SHOP_SKINS.map(skin => {
              const isUnlocked = unlockedSkins.includes(skin.id);
              const isEquipped = currentSkin === skin.id;
              return (
                <TouchableOpacity key={skin.id} style={[styles.skinCard, isEquipped && styles.skinCardEquipped]} onPress={() => buySkin(skin)} activeOpacity={0.8}>
                  {skin.type === 'color' ? (
                     <View style={[styles.skinPreviewColor, { backgroundColor: skin.color }]}><Text style={styles.skinPreviewEmoji}>{skin.headEmoji}</Text></View>
                  ) : (
                     <Image source={require('./assets/head.png')} style={styles.skinPreviewImg} />
                  )}
                  <Text style={styles.skinName}>{skin.name}</Text>
                  <Text style={[styles.skinCost, isUnlocked && styles.skinCostUnlocked]}>
                    {isEquipped ? '已装备' : isUnlocked ? '使用' : `${skin.cost} kcal`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.sectionTitle}>🧬 基因进化</Text>
          {UPGRADE_TYPES.map(upg => {
            const currentLevel = upgrades[upg.id];
            const isMax = currentLevel >= upg.maxLevel;
            const cost = Math.floor(upg.baseCost * Math.pow(upg.costMultiplier, currentLevel));
            const canAfford = cumulativeScore >= cost;
            return (
              <View key={upg.id} style={styles.upgradeRow}>
                <View style={styles.upgradeInfo}>
                  <Text style={styles.upgradeName}>{upg.name} (Lv.{currentLevel}/{upg.maxLevel})</Text>
                  <Text style={styles.upgradeDesc}>{upg.desc}</Text>
                </View>
                <TouchableOpacity 
                  style={[styles.buyBtn, isMax ? styles.buyBtnMax : (!canAfford && styles.buyBtnDisabled)]} 
                  onPress={() => buyUpgrade(upg)} disabled={isMax} activeOpacity={0.8}
                >
                  <Text style={styles.buyBtnText}>{isMax ? '已满级' : `升级: ${cost}`}</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.menuContainer}>
      <ScrollView contentContainerStyle={styles.menuBoxScroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.menuTitle}>良子大作战</Text>
        <Text style={styles.menuSubtitle}>超绝猪猪宝宝的进食之旅</Text>
        <View style={styles.cumulativeBox}>
           <Text style={styles.cumulativeTitle}>🔥 生涯累计总摄入 🔥</Text>
           <Text style={styles.cumulativeValue}>{cumulativeScore.toLocaleString()} <Text style={styles.cumulativeUnit}>kcal</Text></Text>
        </View>
        <TouchableOpacity style={styles.startButton} onPress={onStart} activeOpacity={0.8}>
          <Text style={styles.startButtonText}>开始进食 (Start Game)</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.startButton, styles.shopButton]} activeOpacity={0.9} onPress={() => setShowShop(true)}>
          <Text style={styles.shopButtonText}>🛍️ 卡路里商城 (皮肤/升级)</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.startButton, styles.multiplayerButton]} activeOpacity={0.9} onPress={() => alert('联机服务器建设中，敬请期待！')}>
          <Text style={styles.multiplayerButtonText}>联机对战 (开发中)</Text>
        </TouchableOpacity>
        <View style={styles.settingsBox}>
          <Text style={styles.sectionTitle}>⚙️ 基础设置</Text>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>游戏音效 / BGM</Text>
            <TouchableOpacity style={[styles.toggleBtn, soundEnabled ? styles.toggleOn : styles.toggleOff]} onPress={() => setSoundEnabled(!soundEnabled)}>
              <Text style={styles.toggleText}>{soundEnabled ? '开启' : '关闭'}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>全局音量</Text>
            <View style={styles.volumeControl}>
              {[0.2, 0.4, 0.6, 0.8, 1.0].map(v => (
                <TouchableOpacity key={v} onPress={() => setVolume(v)} style={[styles.volBlock, { backgroundColor: volume >= v ? '#00E676' : '#444' }]} />
              ))}
            </View>
          </View>
        </View>
        <View style={styles.leaderboardBox}>
          <Text style={styles.sectionTitle}>🏆 最高摄入榜单 (Top 5)</Text>
          {highScores.length === 0 ? (
            <Text style={styles.emptyBoard}>暂无记录，快去干饭！</Text>
          ) : (
            highScores.map((score: number, idx: number) => (
              <View key={idx} style={styles.scoreRow}>
                <Text style={styles.scoreRank}>#{idx + 1}</Text>
                <Text style={styles.scoreValue}>{score} kcal</Text>
              </View>
            ))
          )}
        </View>
        <View style={styles.developerBox}>
          <Text style={styles.developerText}>版本 v1.1</Text>
          <Text style={styles.developerText}>开发者: 王佳羽 | Antigravity</Text>
          <Text style={styles.developerText}>© 2026 All Rights Reserved</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

// ==========================================
// Game Engine Component
// ==========================================
const GameEngine = ({ soundObjectsRef, soundEnabled, volume, onExit, onGameOverScore, currentSkin, upgrades }: any) => {
  const [tick, setTick] = useState(0);
  const [joystick, setJoystick] = useState({ active: false, originX: 0, originY: 0, moveX: 0, moveY: 0 });
  const [isGameOver, setIsGameOver] = useState(false);
  const [finalScore, setFinalScore] = useState(0);
  const [isPaused, setIsPaused] = useState(false); 

  const joystickOriginRef = useRef({ x: 0, y: 0 }).current;
  const gameState = useRef({
    snakes: [] as Snake[],
    foodsPool: Array.from({ length: MAX_FOODS }, (_, i) => ({ id: i.toString(), active: false, x: 0, y: 0, typeId: '', emoji: '', score: 0, grow: 0, size: 0, isCorpse: false, gridIdx: -1 })) as Food[],
    foodGrid: Array.from({ length: GRID_COLS * GRID_COLS }, () => [] as number[]),
    isGameOver: false,
    isPaused: false,
  }).current;

  const handlePause = (paused: boolean) => {
    setIsPaused(paused);
    gameState.isPaused = paused;
    setJoystick({ active: false, originX: 0, originY: 0, moveX: 0, moveY: 0 });
  };

  const playerGrowthMult = 1 + upgrades.growth * 0.1;
  const playerLenBoost = upgrades.length * 3;
  const playerTurnBoost = upgrades.turn * 0.02;

  const playSound = async (id: string) => {
    if (!soundEnabled) return;
    const sound = soundObjectsRef.current[id];
    if (sound) {
      await sound.setVolumeAsync(volume);
      await sound.replayAsync();
    }
  };

  const getGridIdx = (x: number, y: number) => {
    const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(x / GRID_SIZE)));
    const row = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(y / GRID_SIZE)));
    return row * GRID_COLS + col;
  };

  const spawnFood = (customProps?: any) => {
    const poolIdx = gameState.foodsPool.findIndex(f => !f.active);
    if (poolIdx === -1) return;
    
    const f = gameState.foodsPool[poolIdx];
    f.active = true;
    f.x = customProps?.x ?? (Math.random() * (MAP_SIZE - 100) + 50);
    f.y = customProps?.y ?? (Math.random() * (MAP_SIZE - 100) + 50);
    
    if (customProps?.isCorpse) {
      Object.assign(f, customProps);
    } else {
      const isPoison = Math.random() < 0.10;
      const template = isPoison ? POISON : FOOD_TYPES[Math.floor(Math.random() * FOOD_TYPES.length)];
      f.typeId = template.typeId || '';
      f.emoji = template.emoji;
      f.score = template.score;
      f.grow = template.grow;
      f.size = 0;
      f.isCorpse = false;
    }
    
    const gIdx = getGridIdx(f.x, f.y);
    f.gridIdx = gIdx;
    gameState.foodGrid[gIdx].push(poolIdx);
  };

  const removeFood = (poolIdx: number) => {
    const f = gameState.foodsPool[poolIdx];
    f.active = false;
    const gIdx = f.gridIdx;
    if (gIdx !== -1) {
      const arr = gameState.foodGrid[gIdx];
      const i = arr.indexOf(poolIdx);
      if (i !== -1) arr.splice(i, 1);
    }
  };

  const spawnBot = (id: string): Snake => ({
    id, isBot: true,
    head: { x: Math.random() * (MAP_SIZE - 400) + 200, y: Math.random() * (MAP_SIZE - 400) + 200, angle: Math.random() * Math.PI * 2 },
    hx: new Float32Array(MAX_HISTORY), hy: new Float32Array(MAX_HISTORY), ha: new Float32Array(MAX_HISTORY),
    hHead: -1, hLen: 0,
    targetAngle: Math.random() * Math.PI * 2,
    length: INITIAL_LENGTH + Math.floor(Math.random() * 20), score: 0, isDead: false,
  });

  const initGame = () => {
    gameState.snakes = [{ 
      id: 'player', isBot: false, 
      head: { x: MAP_SIZE / 2, y: MAP_SIZE / 2, angle: 0 }, 
      hx: new Float32Array(MAX_HISTORY), hy: new Float32Array(MAX_HISTORY), ha: new Float32Array(MAX_HISTORY),
      hHead: -1, hLen: 0,
      targetAngle: 0, length: INITIAL_LENGTH + playerLenBoost, score: 0, isDead: false 
    }];
    for (let i = 0; i < 8; i++) gameState.snakes.push(spawnBot(`bot_${i}`));
    
    for(let i=0; i<gameState.foodGrid.length; i++) gameState.foodGrid[i] = [];
    for(let i=0; i<gameState.foodsPool.length; i++) gameState.foodsPool[i].active = false;
    for (let i = 0; i < 150; i++) spawnFood();
    
    gameState.isGameOver = false;
    setIsGameOver(false);
    setFinalScore(0);
  };

  useEffect(() => { initGame(); }, []);

  const spawnCorpseFoods = (snake: Snake) => {
    const scale = getScale(snake.score);
    const speed = getSpeed(snake.score, !snake.isBot, upgrades);
    const dropRate = Math.max(1, Math.floor(SEGMENT_SPACING * scale / speed));
    
    for (let i = 0; i < snake.hLen; i += dropRate) {
      const realIdx = (snake.hHead - snake.hLen + 1 + i + MAX_HISTORY * 2) % MAX_HISTORY;
      const segX = snake.hx[realIdx];
      const segY = snake.hy[realIdx];
      spawnFood({
        x: segX + (Math.random() * 40 - 20), y: segY + (Math.random() * 40 - 20),
        ...CORPSE_FOOD, isCorpse: true, size: 30 * scale,
      });
    }
  };

  useEffect(() => {
    if (isGameOver || isPaused) return;
    gameState.isGameOver = false;
    let animationFrameId: number;
    let lastPhysicsTime = Date.now();
    let lastRenderTime = Date.now();

    const loop = () => {
      if (gameState.isGameOver || gameState.isPaused) return;
      const now = Date.now();
      if (now - lastPhysicsTime >= 16) {
        lastPhysicsTime = now;
        updatePhysics();
      }
      if (now - lastRenderTime >= 33) {
        lastRenderTime = now;
        setTick(t => t + 1);
      }
      if (!gameState.isGameOver) animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);

    const sfxInterval = setInterval(() => {
      if (gameState.isGameOver || gameState.isPaused) return;
      const randomSfx = RANDOM_SFX[Math.floor(Math.random() * RANDOM_SFX.length)];
      playSound(randomSfx.id);
    }, 10000);

    return () => {
      cancelAnimationFrame(animationFrameId);
      clearInterval(sfxInterval);
    };
  }, [isGameOver, isPaused]);

  const triggerGameOver = (score: number) => {
    if (gameState.isGameOver || gameState.isPaused) return;
    gameState.isGameOver = true;
    setFinalScore(score); 
    setIsGameOver(true);
    triggerHaptic('error');
    setJoystick({ active: false, originX: 0, originY: 0, moveX: 0, moveY: 0 });
    onGameOverScore(score);
  };

  const updatePhysics = () => {
    for (const snake of gameState.snakes) {
      if (!snake.isBot || snake.isDead) continue;
      if (Math.random() < 0.05) snake.targetAngle += (Math.random() - 0.5);
      let nearestFood = null;
      const searchRadius = 500 * getScale(snake.score);
      let minDist = searchRadius; 

      const startCol = Math.max(0, Math.floor((snake.head.x - searchRadius) / GRID_SIZE));
      const endCol = Math.min(GRID_COLS - 1, Math.floor((snake.head.x + searchRadius) / GRID_SIZE));
      const startRow = Math.max(0, Math.floor((snake.head.y - searchRadius) / GRID_SIZE));
      const endRow = Math.min(GRID_COLS - 1, Math.floor((snake.head.y + searchRadius) / GRID_SIZE));

      for (let r = startRow; r <= endRow; r++) {
        for (let c = startCol; c <= endCol; c++) {
          const cell = gameState.foodGrid[r * GRID_COLS + c];
          for (let i = 0; i < cell.length; i++) {
            const f = gameState.foodsPool[cell[i]];
            if (!f.active) continue;
            if (Math.abs(snake.head.x - f.x) > searchRadius || Math.abs(snake.head.y - f.y) > searchRadius) continue;
            const dist = Math.hypot(snake.head.x - f.x, snake.head.y - f.y);
            if (dist < minDist) { minDist = dist; nearestFood = f; }
          }
        }
      }
      if (nearestFood) snake.targetAngle = Math.atan2(nearestFood.y - snake.head.y, nearestFood.x - snake.head.x);
    }

    for (const snake of gameState.snakes) {
      if (snake.isDead) continue;
      const speed = getSpeed(snake.score, !snake.isBot, upgrades);
      const scale = getScale(snake.score);
      const framesPerSeg = Math.max(1, Math.floor(SEGMENT_SPACING * scale / speed));

      let diff = snake.targetAngle - snake.head.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      
      const turnSpeed = snake.isBot ? 0.08 : (0.15 + playerTurnBoost);
      if (Math.abs(diff) < turnSpeed) {
        snake.head.angle = snake.targetAngle;
      } else {
        snake.head.angle += Math.sign(diff) * turnSpeed;
      }

      snake.head.x += Math.cos(snake.head.angle) * speed;
      snake.head.y += Math.sin(snake.head.angle) * speed;
      
      snake.hHead = (snake.hHead + 1) % MAX_HISTORY;
      snake.hx[snake.hHead] = snake.head.x;
      snake.hy[snake.hHead] = snake.head.y;
      snake.ha[snake.hHead] = snake.head.angle;
      
      const maxHistory = Math.min(MAX_HISTORY, snake.length * framesPerSeg + 10);
      snake.hLen = Math.min(snake.hLen + 1, maxHistory);
    }

    for (let i = 0; i < gameState.snakes.length; i++) {
      const A = gameState.snakes[i];
      if (A.isDead) continue;
      
      const scaleA = getScale(A.score);
      const headRadiusA = 25 * scaleA;

      if (A.head.x < 0 || A.head.x > MAP_SIZE || A.head.y < 0 || A.head.y > MAP_SIZE) {
        A.isDead = true;
        spawnCorpseFoods(A);
        if (!A.isBot) triggerGameOver(A.score);
        continue;
      }

      let died = false;
      for (let j = 0; j < gameState.snakes.length; j++) {
        const B = gameState.snakes[j];
        if (A.id === B.id || B.isDead) continue;
        
        const scaleB = getScale(B.score);
        const segRadiusB = 20 * scaleB;
        const framesPerSegB = Math.max(1, Math.floor(SEGMENT_SPACING * scaleB / getSpeed(B.score, !B.isBot, upgrades)));

        if (Math.hypot(A.head.x - B.head.x, A.head.y - B.head.y) > 1000 * Math.max(scaleA, scaleB)) continue;

        for (let k = 0; k < B.hLen; k += framesPerSegB) {
          const realIdx = (B.hHead - B.hLen + 1 + k + MAX_HISTORY * 2) % MAX_HISTORY;
          const segX = B.hx[realIdx];
          const segY = B.hy[realIdx];
          
          if (Math.abs(A.head.x - segX) > (headRadiusA + segRadiusB) || Math.abs(A.head.y - segY) > (headRadiusA + segRadiusB)) continue;

          const dist = Math.hypot(A.head.x - segX, A.head.y - segY);
          if (dist < headRadiusA * 0.6 + segRadiusB * 0.6) {
            died = true;
            A.isDead = true;
            spawnCorpseFoods(A);
            if (!A.isBot) triggerGameOver(A.score);
            if (A.isBot) {
              setTimeout(() => {
                if (!gameState.isGameOver) gameState.snakes.push(spawnBot(`bot_${Math.random()}`));
              }, 3000);
            }
            break;
          }
        }
        if (died) break;
      }

      if (!A.isDead) {
        const searchRadius = 100 + headRadiusA; 
        const startCol = Math.max(0, Math.floor((A.head.x - searchRadius) / GRID_SIZE));
        const endCol = Math.min(GRID_COLS - 1, Math.floor((A.head.x + searchRadius) / GRID_SIZE));
        const startRow = Math.max(0, Math.floor((A.head.y - searchRadius) / GRID_SIZE));
        const endRow = Math.min(GRID_COLS - 1, Math.floor((A.head.y + searchRadius) / GRID_SIZE));

        for (let r = startRow; r <= endRow; r++) {
          for (let c = startCol; c <= endCol; c++) {
            const cell = gameState.foodGrid[r * GRID_COLS + c];
            for (let idx = cell.length - 1; idx >= 0; idx--) {
              const fIdx = cell[idx];
              const f = gameState.foodsPool[fIdx];
              if (!f.active) continue;
              if (Math.abs(A.head.x - f.x) > 100 * scaleA || Math.abs(A.head.y - f.y) > 100 * scaleA) continue;
              const foodDist = Math.hypot(A.head.x - f.x, A.head.y - f.y);
              const eatRadius = headRadiusA + (f.size ? f.size/2 : 20);
              
              if (foodDist < eatRadius) {
                const multiplier = Math.pow(scaleA, 1.5);
                const isPlayer = !A.isBot;
                const actualScore = Math.round(f.score * multiplier * (isPlayer ? playerGrowthMult : 1));
                const actualGrow = Math.max(1, Math.round(f.grow * scaleA * (isPlayer ? playerGrowthMult : 1)));

                A.score += actualScore;
                A.length += actualGrow;
                if (A.length < 2) A.length = 2;
                
                if (isPlayer) {
                  triggerHaptic(f.score < 0 ? 'error' : 'success');
                  if (f.typeId) playSound(f.typeId);
                }
                
                removeFood(fIdx);
                if (!f.isCorpse) spawnFood();
              }
            }
          }
        }
      }
    }
    
    gameState.snakes = gameState.snakes.filter(s => !s.isDead);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        if (gameState.isGameOver || gameState.isPaused) return;
        const { pageX, pageY } = evt.nativeEvent;
        joystickOriginRef.x = pageX;
        joystickOriginRef.y = pageY;
        setJoystick({ active: true, originX: pageX, originY: pageY, moveX: pageX, moveY: pageY });
      },
      onPanResponderMove: (evt, gestureState) => {
        if (gameState.isGameOver || gameState.isPaused) return;
        const { pageX, pageY } = evt.nativeEvent;
        setJoystick(prev => ({ ...prev, moveX: pageX, moveY: pageY }));
        const dx = pageX - joystickOriginRef.x;
        const dy = pageY - joystickOriginRef.y;
        if (Math.hypot(dx, dy) > 10) {
          const player = gameState.snakes.find(s => s.id === 'player');
          if (player) player.targetAngle = Math.atan2(dy, dx);
        }
      },
      onPanResponderRelease: () => setJoystick(prev => ({ ...prev, active: false })),
      onPanResponderTerminate: () => setJoystick(prev => ({ ...prev, active: false })),
    })
  ).current;

  const player = gameState.snakes.find(s => s.id === 'player');
  const camX = player ? player.head.x : MAP_SIZE / 2;
  const camY = player ? player.head.y : MAP_SIZE / 2;

  const viewLeft = camX - width / 2 - 300;
  const viewRight = camX + width / 2 + 300;
  const viewTop = camY - height / 2 - 300;
  const viewBottom = camY + height / 2 + 300;

  const isVisible = (x: number, y: number) => x > viewLeft && x < viewRight && y > viewTop && y < viewBottom;

  const startCol = Math.max(0, Math.floor(viewLeft / GRID_SIZE));
  const endCol = Math.min(GRID_COLS - 1, Math.floor(viewRight / GRID_SIZE));
  const startRow = Math.max(0, Math.floor(viewTop / GRID_SIZE));
  const endRow = Math.min(GRID_COLS - 1, Math.floor(viewBottom / GRID_SIZE));

  const visibleFoods = [];
  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      const cell = gameState.foodGrid[r * GRID_COLS + c];
      for (let i = 0; i < cell.length; i++) {
        const f = gameState.foodsPool[cell[i]];
        if (f.active && isVisible(f.x, f.y)) visibleFoods.push(f);
      }
    }
  }

  const cameraTransform = [{ translateX: -camX + width / 2 }, { translateY: -camY + height / 2 }];
  const skinDef = SHOP_SKINS.find(s => s.id === currentSkin) || SHOP_SKINS[0];

  return (
    <View style={styles.background} {...panResponder.panHandlers}>
      <View style={[styles.world, { transform: cameraTransform }]}>
        <View style={styles.mapBoundary} />

        {visibleFoods.map(f => (
          <View key={f.id} style={[styles.foodContainer, { left: f.x - 20, top: f.y - 20 }]}>
             <Text style={[styles.foodEmoji, f.size ? { fontSize: f.size } : null]}>{f.emoji}</Text>
          </View>
        ))}

        {gameState.snakes.map(snake => {
           if (snake.isDead) return null;
           const scale = getScale(snake.score);
           const bellySize = 50 * scale;
           const headSize = 60 * scale;
           const speed = getSpeed(snake.score, !snake.isBot, upgrades);
           const framesPerSeg = Math.max(1, Math.floor(SEGMENT_SPACING * scale / speed));
           const maxI = Math.min(snake.length, Math.floor((snake.hLen - 1) / framesPerSeg));
           
           const visibleSegments = [];
           for (let i = 1; i <= maxI; i++) {
             const realIdx = (snake.hHead - i * framesPerSeg + MAX_HISTORY * 100) % MAX_HISTORY;
             const segX = snake.hx[realIdx];
             const segY = snake.hy[realIdx];
             
             if (isVisible(segX, segY)) {
               visibleSegments.push({ x: segX, y: segY, index: i });
               if (visibleSegments.length >= 60) break;
             }
           }

           const headVisible = isVisible(snake.head.x, snake.head.y);
           if (!headVisible && visibleSegments.length === 0) return null;

           const isPlayer = !snake.isBot;

           return (
             <React.Fragment key={snake.id}>
               {visibleSegments.map(({x, y, index}) => {
                  const segScale = Math.max(0.6, 1 - (index / snake.length) * 0.3);
                  
                  if (!isPlayer) {
                     return (
                        <View key={index} style={{
                          position: 'absolute', left: x - bellySize/2, top: y - bellySize/2, 
                          width: bellySize, height: bellySize, borderRadius: bellySize/2, 
                          backgroundColor: '#FFB5A7', transform: [{ scale: segScale }] 
                        }} />
                     );
                  }
                  
                  if (skinDef.type === 'color') {
                     return (
                        <View key={index} style={{
                          position: 'absolute', left: x - bellySize/2, top: y - bellySize/2, 
                          width: bellySize, height: bellySize, borderRadius: bellySize/2, 
                          backgroundColor: skinDef.color, transform: [{ scale: segScale }],
                          borderWidth: 2, borderColor: 'rgba(0,0,0,0.2)'
                        }} />
                     );
                  }

                  return (
                    <Image key={index} source={require('./assets/belly.png')}
                      style={{ 
                        position: 'absolute', left: x - bellySize/2, top: y - bellySize/2, 
                        width: bellySize, height: bellySize, borderRadius: bellySize/2,
                        transform: [{ scale: segScale }] 
                      }}
                    />
                  );
               })}

               {headVisible && (
                 (isPlayer && skinDef.type === 'color') ? (
                   <View style={{
                     position: 'absolute', left: snake.head.x - headSize/2, top: snake.head.y - headSize/2, 
                     width: headSize, height: headSize, borderRadius: headSize/2, 
                     backgroundColor: skinDef.color, transform: [{ rotate: `${snake.head.angle + Math.PI/2}rad` }],
                     justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'rgba(0,0,0,0.3)'
                   }}>
                     <Text style={{fontSize: headSize*0.5, transform: [{rotate: '-90deg'}]}}>{skinDef.headEmoji}</Text>
                   </View>
                 ) : (
                   <Image source={require('./assets/head.png')} style={{ 
                     position: 'absolute', left: snake.head.x - headSize/2, top: snake.head.y - headSize/2, 
                     width: headSize, height: headSize, borderRadius: headSize/2, 
                     transform: [{ rotate: `${snake.head.angle + Math.PI/2}rad` }] 
                   }} />
                 )
               )}
             </React.Fragment>
           );
        })}
      </View>

      <SafeAreaView style={styles.uiLayer} pointerEvents="box-none">
        <View style={styles.topBar}>
          <View style={styles.scoreBoard}>
            <Text style={styles.scoreTitle}>良子的卡路里</Text>
            <Text style={styles.scoreText}>{player ? Math.max(0, player.score) : Math.max(0, finalScore)} kcal</Text>
          </View>
          <TouchableOpacity onPress={() => handlePause(true)} style={styles.pauseBtn} activeOpacity={0.8}>
            <Text style={styles.pauseBtnText}>⏸️</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {joystick.active && !isGameOver && !isPaused && (
        <View style={[styles.joystickBase, { left: joystick.originX - 60, top: joystick.originY - 60 }]} pointerEvents="none">
          <View style={[styles.joystickKnob, { transform: [{ translateX: Math.max(-60, Math.min(60, joystick.moveX - joystick.originX)) }, { translateY: Math.max(-60, Math.min(60, joystick.moveY - joystick.originY)) }] }]} />
        </View>
      )}


      {isPaused && !isGameOver && (
        <View style={styles.gameOverOverlay}>
          <View style={styles.gameOverModal}>
            <Text style={styles.gameOverTitle}>游戏暂停</Text>
            <TouchableOpacity onPress={() => handlePause(false)} activeOpacity={0.8} style={styles.resetBtn}>
              <Text style={styles.resetBtnText}>继续干饭</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onExit} activeOpacity={0.8} style={[styles.resetBtn, { backgroundColor: '#FF6B6B', marginTop: 15 }]}>
              <Text style={styles.resetBtnText}>返回主菜单</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      {isGameOver && (
        <View style={styles.gameOverOverlay}>
          <View style={styles.gameOverModal}>
            <Text style={styles.gameOverTitle}>晕碳了！</Text>
            <Text style={styles.finalScoreText}>最终摄入: {Math.max(0, finalScore)} kcal</Text>
            <TouchableOpacity onPress={initGame} activeOpacity={0.8} style={styles.resetBtn}>
              <Text style={styles.resetBtnText}>再吃一碗</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onExit} activeOpacity={0.8} style={[styles.resetBtn, { backgroundColor: '#FF6B6B', marginTop: 15 }]}>
              <Text style={styles.resetBtnText}>返回主菜单</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  appContainer: { flex: 1, backgroundColor: '#1A1A24' },
  menuContainer: { flex: 1, backgroundColor: '#0F0F16', justifyContent: 'center', alignItems: 'center' },
  menuBoxScroll: { width: width * 0.85, backgroundColor: '#1A1A24', padding: 30, borderRadius: 25, borderWidth: 1, borderColor: '#333', alignSelf: 'center', marginVertical: 40 },
  menuTitle: { fontSize: 36, color: '#00E676', fontWeight: '900', textAlign: 'center', marginBottom: 5 },
  menuSubtitle: { fontSize: 14, color: '#888', textAlign: 'center', marginBottom: 30 },
  cumulativeBox: { backgroundColor: '#FFD166', padding: 20, borderRadius: 15, alignItems: 'center', marginBottom: 25, shadowColor: '#FFD166', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  cumulativeTitle: { color: '#B23A48', fontSize: 16, fontWeight: '900', marginBottom: 5 },
  cumulativeValue: { color: '#D90429', fontSize: 36, fontWeight: '900' },
  cumulativeUnit: { fontSize: 18, color: '#EF233C' },
  startButton: { backgroundColor: '#00E676', paddingVertical: 16, borderRadius: 12, alignItems: 'center', marginBottom: 15 },
  startButtonText: { color: '#000', fontSize: 18, fontWeight: 'bold' },
  shopButton: { backgroundColor: '#FF9800' },
  shopButtonText: { color: '#FFF', fontSize: 18, fontWeight: 'bold' },
  multiplayerButton: { backgroundColor: '#333', borderWidth: 1, borderColor: '#555' },
  multiplayerButtonText: { color: '#888', fontSize: 16, fontWeight: 'bold' },
  settingsBox: { marginTop: 10 },
  sectionTitle: { color: '#FFF', fontSize: 18, fontWeight: 'bold', marginTop: 20, marginBottom: 15, borderBottomWidth: 1, borderBottomColor: '#333', paddingBottom: 5 },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
  settingLabel: { color: '#CCC', fontSize: 16 },
  toggleBtn: { paddingHorizontal: 20, paddingVertical: 8, borderRadius: 20 },
  toggleOn: { backgroundColor: '#00E676' },
  toggleOff: { backgroundColor: '#444' },
  toggleText: { color: '#000', fontWeight: 'bold' },
  volumeControl: { flexDirection: 'row', gap: 5 },
  volBlock: { width: 12, height: 24, borderRadius: 3 },
  leaderboardBox: { marginTop: 10 },
  emptyBoard: { color: '#666', textAlign: 'center', fontStyle: 'italic', marginVertical: 10 },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.05)', padding: 12, borderRadius: 8, marginBottom: 8 },
  scoreRank: { color: '#FFD166', fontWeight: 'bold' },
  scoreValue: { color: '#FFF', fontWeight: 'bold' },
  
  shopHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  backBtn: { backgroundColor: '#444', paddingHorizontal: 15, paddingVertical: 8, borderRadius: 10 },
  backBtnText: { color: '#FFF', fontWeight: 'bold' },
  skinsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 20 },
  skinCard: { width: '48%', backgroundColor: '#2B2D42', borderRadius: 12, padding: 15, alignItems: 'center', borderWidth: 2, borderColor: 'transparent' },
  skinCardEquipped: { borderColor: '#00E676', backgroundColor: '#1E3B32' },
  skinPreviewImg: { width: 60, height: 60, borderRadius: 30, marginBottom: 10 },
  skinPreviewColor: { width: 60, height: 60, borderRadius: 30, marginBottom: 10, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#111' },
  skinPreviewEmoji: { fontSize: 30 },
  skinName: { color: '#FFF', fontSize: 14, fontWeight: 'bold', marginBottom: 5 },
  skinCost: { color: '#FFD166', fontSize: 12, fontWeight: 'bold' },
  skinCostUnlocked: { color: '#00E676' },
  upgradeRow: { backgroundColor: '#2B2D42', borderRadius: 12, padding: 15, marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  upgradeInfo: { flex: 1, paddingRight: 10 },
  upgradeName: { color: '#FFF', fontSize: 16, fontWeight: 'bold', marginBottom: 4 },
  upgradeDesc: { color: '#888', fontSize: 12 },
  buyBtn: { backgroundColor: '#FFD166', paddingHorizontal: 15, paddingVertical: 10, borderRadius: 8 },
  buyBtnDisabled: { backgroundColor: '#555' },
  buyBtnMax: { backgroundColor: '#00E676' },
  buyBtnText: { color: '#000', fontWeight: 'bold', fontSize: 14 },

  developerBox: { marginTop: 30, paddingTop: 20, borderTopWidth: 1, borderTopColor: '#333', alignItems: 'center' },
  developerText: { color: '#666', fontSize: 12, marginBottom: 4 },

  background: { flex: 1, backgroundColor: '#1A1A24' },
  world: { position: 'absolute', width: MAP_SIZE, height: MAP_SIZE },
  mapBoundary: { position: 'absolute', width: MAP_SIZE, height: MAP_SIZE, borderWidth: 10, borderColor: '#E63946', backgroundColor: '#111118' },
  uiLayer: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', paddingTop: Platform.OS === 'ios' ? 10 : 30 },
  topBar: { flexDirection: 'row', width: '100%', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 20 },
  pauseBtn: { backgroundColor: 'rgba(0,0,0,0.5)', width: 50, height: 50, borderRadius: 25, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)' },
  pauseBtnText: { fontSize: 24 },

  scoreBoard: { backgroundColor: 'rgba(255, 255, 255, 0.1)', paddingHorizontal: 25, paddingVertical: 10, borderRadius: 20, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  scoreTitle: { color: '#FFA69E', fontSize: 14, fontWeight: '900', marginBottom: 2 },
  scoreText: { color: '#FFF', fontSize: 28, fontWeight: 'bold' },
  foodContainer: { position: 'absolute', width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  foodEmoji: { fontSize: 30 },
  joystickBase: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255, 255, 255, 0.1)', borderWidth: 2, borderColor: 'rgba(255, 255, 255, 0.2)', justifyContent: 'center', alignItems: 'center' },
  joystickKnob: { width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(255, 255, 255, 0.5)' },
  gameOverOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  gameOverModal: { backgroundColor: '#2B2D42', padding: 30, borderRadius: 20, alignItems: 'center', borderWidth: 2, borderColor: '#8D99AE', width: '85%' },
  gameOverTitle: { fontSize: 32, color: '#EF233C', fontWeight: '900', marginBottom: 15, textAlign: 'center' },
  finalScoreText: { fontSize: 20, color: '#FFF', fontWeight: 'bold', marginBottom: 30 },
  resetBtn: { backgroundColor: '#FFD166', paddingHorizontal: 30, paddingVertical: 15, borderRadius: 25, width: '100%', alignItems: 'center' },
  resetBtnText: { color: '#000', fontSize: 18, fontWeight: '900' },
});
