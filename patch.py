import re

with open('/Users/adt/Documents/良子贪吃蛇/App.tsx', 'r') as f:
    content = f.read()

# Replace Snake interface
old_snake = """interface Snake {
  id: string;
  isBot: boolean;
  head: { x: number; y: number; angle: number };
  history: { x: number; y: number; angle: number }[];
  targetAngle: number;
  length: number;
  score: number;
  isDead: boolean;
}"""

new_snake = """interface Snake {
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
}"""

content = content.replace(old_snake, new_snake)

# Replace GameEngine
start_marker = "const GameEngine = ({ soundObjectsRef, soundEnabled, volume, onExit, onGameOverScore }: any) => {"
end_marker = "const styles = StyleSheet.create({"

start_idx = content.find(start_marker)
end_idx = content.find(end_marker)

new_game_engine = """const GameEngine = ({ soundObjectsRef, soundEnabled, volume, onExit, onGameOverScore }: any) => {
  const [tick, setTick] = useState(0);
  const [joystick, setJoystick] = useState({ active: false, originX: 0, originY: 0, moveX: 0, moveY: 0 });
  const [isGameOver, setIsGameOver] = useState(false);
  const [finalScore, setFinalScore] = useState(0); 

  const joystickOriginRef = useRef({ x: 0, y: 0 }).current;
  const gameState = useRef({
    snakes: [] as Snake[],
    foodsPool: Array.from({ length: MAX_FOODS }, (_, i) => ({ id: i.toString(), active: false, x: 0, y: 0, typeId: '', emoji: '', score: 0, grow: 0, size: 0, isCorpse: false, gridIdx: -1 })) as Food[],
    foodGrid: Array.from({ length: GRID_COLS * GRID_COLS }, () => [] as number[]),
    isGameOver: false,
  }).current;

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
      targetAngle: 0, length: INITIAL_LENGTH, score: 0, isDead: false 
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
    const speed = getSpeed(snake.score);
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
    if (isGameOver) return;
    gameState.isGameOver = false;
    let animationFrameId: number;
    let lastPhysicsTime = Date.now();
    let lastRenderTime = Date.now();

    const loop = () => {
      if (gameState.isGameOver) return;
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
      if (gameState.isGameOver) return;
      const randomSfx = RANDOM_SFX[Math.floor(Math.random() * RANDOM_SFX.length)];
      playSound(randomSfx.id);
    }, 10000);

    return () => {
      cancelAnimationFrame(animationFrameId);
      clearInterval(sfxInterval);
    };
  }, [isGameOver]);

  const triggerGameOver = (score: number) => {
    if (gameState.isGameOver) return;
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
      const speed = getSpeed(snake.score);
      const scale = getScale(snake.score);
      const framesPerSeg = Math.max(1, Math.floor(SEGMENT_SPACING * scale / speed));

      let diff = snake.targetAngle - snake.head.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      
      const turnSpeed = snake.isBot ? 0.08 : 0.15;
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
        const framesPerSegB = Math.max(1, Math.floor(SEGMENT_SPACING * scaleB / getSpeed(B.score)));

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
                const actualScore = Math.round(f.score * multiplier);
                const actualGrow = Math.max(1, Math.round(f.grow * scaleA));

                A.score += actualScore;
                A.length += actualGrow;
                if (A.length < 2) A.length = 2;
                
                if (!A.isBot) {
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
        if (gameState.isGameOver) return;
        const { pageX, pageY } = evt.nativeEvent;
        joystickOriginRef.x = pageX;
        joystickOriginRef.y = pageY;
        setJoystick({ active: true, originX: pageX, originY: pageY, moveX: pageX, moveY: pageY });
      },
      onPanResponderMove: (evt, gestureState) => {
        if (gameState.isGameOver) return;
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
           const speed = getSpeed(snake.score);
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

           return (
             <React.Fragment key={snake.id}>
               {visibleSegments.map(({x, y, index}) => {
                  const segScale = Math.max(0.6, 1 - (index / snake.length) * 0.3);
                  
                  if (snake.isBot) {
                     return (
                        <View
                          key={index}
                          style={{
                            position: 'absolute', left: x - bellySize/2, top: y - bellySize/2, 
                            width: bellySize, height: bellySize, borderRadius: bellySize/2, 
                            backgroundColor: '#FFB5A7', 
                            transform: [{ scale: segScale }] 
                          }}
                        />
                     );
                  }
                  
                  return (
                    <Image
                      key={index}
                      source={require('./assets/belly.png')}
                      style={{ 
                        position: 'absolute', left: x - bellySize/2, top: y - bellySize/2, 
                        width: bellySize, height: bellySize, borderRadius: bellySize/2,
                        transform: [{ scale: segScale }] 
                      }}
                    />
                  );
               })}

               {headVisible && (
                 <Image 
                   source={require('./assets/head.png')} 
                   style={{ 
                     position: 'absolute', left: snake.head.x - headSize/2, top: snake.head.y - headSize/2, 
                     width: headSize, height: headSize, borderRadius: headSize/2, 
                     transform: [{ rotate: `${snake.head.angle + Math.PI/2}rad` }] 
                   }} 
                 />
               )}
             </React.Fragment>
           );
        })}
      </View>

      <SafeAreaView style={styles.uiLayer} pointerEvents="none">
        <View style={styles.scoreBoard}>
          <Text style={styles.scoreTitle}>良子的卡路里</Text>
          <Text style={styles.scoreText}>{player ? Math.max(0, player.score) : Math.max(0, finalScore)} kcal</Text>
        </View>
      </SafeAreaView>

      {joystick.active && !isGameOver && (
        <View style={[styles.joystickBase, { left: joystick.originX - 60, top: joystick.originY - 60 }]} pointerEvents="none">
          <View style={[styles.joystickKnob, { transform: [{ translateX: Math.max(-60, Math.min(60, joystick.moveX - joystick.originX)) }, { translateY: Math.max(-60, Math.min(60, joystick.moveY - joystick.originY)) }] }]} />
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
"""
content = content[:start_idx] + new_game_engine + "\n\n" + content[end_idx:]

with open('/Users/adt/Documents/良子贪吃蛇/App.tsx', 'w') as f:
    f.write(content)

print("Done")
