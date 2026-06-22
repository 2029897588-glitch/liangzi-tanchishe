import os

with open('/Users/adt/Documents/良子贪吃蛇/App.tsx', 'r') as f:
    content = f.read()

# 1. State and handlePause
content = content.replace(
    'const [finalScore, setFinalScore] = useState(0);',
    'const [finalScore, setFinalScore] = useState(0);\n  const [isPaused, setIsPaused] = useState(false);'
)

content = content.replace(
    'isGameOver: false,\n  }).current;',
    'isGameOver: false,\n    isPaused: false,\n  }).current;\n\n  const handlePause = (paused: boolean) => {\n    setIsPaused(paused);\n    gameState.isPaused = paused;\n    setJoystick({ active: false, originX: 0, originY: 0, moveX: 0, moveY: 0 });\n  };'
)

# 2. useEffect dependencies and early return
content = content.replace(
    '  useEffect(() => {\n    if (isGameOver) return;',
    '  useEffect(() => {\n    if (isGameOver || isPaused) return;'
)
content = content.replace(
    '  }, [isGameOver]);',
    '  }, [isGameOver, isPaused]);'
)

# 3. PanResponder
content = content.replace(
    'if (gameState.isGameOver) return;',
    'if (gameState.isGameOver || gameState.isPaused) return;'
)

# 4. UI Layer
old_ui = """      <SafeAreaView style={styles.uiLayer} pointerEvents="none">
        <View style={styles.scoreBoard}>
          <Text style={styles.scoreTitle}>良子的卡路里</Text>
          <Text style={styles.scoreText}>{player ? Math.max(0, player.score) : Math.max(0, finalScore)} kcal</Text>
        </View>
      </SafeAreaView>"""

new_ui = """      <SafeAreaView style={styles.uiLayer} pointerEvents="box-none">
        <View style={styles.topBar}>
          <View style={styles.scoreBoard}>
            <Text style={styles.scoreTitle}>良子的卡路里</Text>
            <Text style={styles.scoreText}>{player ? Math.max(0, player.score) : Math.max(0, finalScore)} kcal</Text>
          </View>
          <TouchableOpacity onPress={() => handlePause(true)} style={styles.pauseBtn} activeOpacity={0.8}>
            <Text style={styles.pauseBtnText}>⏸️</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>"""

content = content.replace(old_ui, new_ui)

# 5. Modals and joystick
content = content.replace(
    '{joystick.active && !isGameOver && (',
    '{joystick.active && !isGameOver && !isPaused && ('
)

pause_modal = """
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
"""
content = content.replace(
    '      {isGameOver && (',
    pause_modal + '      {isGameOver && ('
)

# 6. Styles
new_styles = """
  topBar: { flexDirection: 'row', width: '100%', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 20 },
  pauseBtn: { backgroundColor: 'rgba(0,0,0,0.5)', width: 50, height: 50, borderRadius: 25, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)' },
  pauseBtnText: { fontSize: 24 },
"""
content = content.replace(
    '  uiLayer: { position: \'absolute\', top: 0, left: 0, right: 0, alignItems: \'center\', paddingTop: Platform.OS === \'ios\' ? 10 : 30 },',
    '  uiLayer: { position: \'absolute\', top: 0, left: 0, right: 0, alignItems: \'center\', paddingTop: Platform.OS === \'ios\' ? 10 : 30 },' + new_styles
)

with open('/Users/adt/Documents/良子贪吃蛇/App.tsx', 'w') as f:
    f.write(content)

print("Pause menu patched.")
