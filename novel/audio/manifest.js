/* =====================================================================
   《南行》音频索引
   ---------------------------------------------------------------------
   BGM（−14.6～−15 LUFS，彼此一致）
     dorm     Quiet Piano  —— 序幕·教员宿舍
     alley    破巷旧调     —— 车站讨价还价那一段
     street   南京街头     —— 第二幕街头
     search   士兵查车     —— 徐州荒野（前 30 秒循环）
     reunion  重逢         —— 终幕她察觉那一刻
     memory   回忆片段     —— 所有闪回
   SFX（AI 生成，已统一 −20 LUFS）
     station  车站大厅（环境音，循环）
     drizzle  南京细雨（环境音，循环）
     rails    铁轨（环境音，循环）
     door-creak 木门吱呀 · thud 撞铁皮 · flash 镁光灯
     brake    列车刹车 · paper 撕纸
   ===================================================================== */
window.AUDIO_MANIFEST = {

  /* 每一幕的默认曲目（场景自己有 bgm 时以场景为准） */
  // 每幕默认曲目：全部留空——每个场景自己带 bgm，避免"回落到本章主题曲"
  chapterBgm: {
    prologue: null,
    act1: null,
    act2: null,
    finale: null
  },

  bgm: {
    dorm:    { file: "novel/audio/bgm/dorm.mp3",    gain: 0.45, loop: true },
    alley:   { file: "novel/audio/bgm/alley.mp3",   gain: 0.30, loop: true },
    street:  { file: "novel/audio/bgm/street.mp3",  gain: 0.50, loop: true },
    search:  { file: "novel/audio/bgm/search.mp3",  gain: 0.52, loop: false, gap: 10000, fadeOut: 3 },
    reunion: { file: "novel/audio/bgm/reunion.mp3", gain: 0.46, loop: true },
    memory:  { file: "novel/audio/bgm/memory.mp3",  gain: 0.42, loop: true }
  },

  /* 环境音（循环，随场景起停）+ 一次性音效 */
  sfx: {
    /* —— 环境音（循环）：整体压低，只做"房间还在"的底 —— */
    station:      { file: "novel/audio/sfx/station.mp3",      gain: 0.20, loop: true },
    drizzle:      { file: "novel/audio/sfx/drizzle.mp3",      gain: 0.18, loop: true },
    "drizzle-indoor": { file: "novel/audio/sfx/drizzle-indoor.mp3", gain: 0.13, loop: true },
    rails:        { file: "novel/audio/sfx/rails.mp3",        gain: 0.22, loop: true },
    "rain-iron":  { file: "novel/audio/sfx/rain-iron.mp3",    gain: 0.18, loop: true },
    "press-ground": { file: "novel/audio/sfx/press-ground.mp3", gain: 0.18, loop: true },
    "press-up":     { file: "novel/audio/sfx/press-up.mp3",     gain: 0.17, loop: true },

    /* —— 一次性：只压事件，不压动作 —— */
    "door-creak": { file: "novel/audio/sfx/door-creak.mp3", gain: 0.30 },
    "door-iron":  { file: "novel/audio/sfx/door-iron.mp3",  gain: 0.34 },
    boots:        { file: "novel/audio/sfx/boots.mp3",      gain: 0.30 },
    knock:        { file: "novel/audio/sfx/knock.mp3",      gain: 0.26 },
    latch:        { file: "novel/audio/sfx/latch.mp3",      gain: 0.20 },
    steam:        { file: "novel/audio/sfx/steam.mp3",      gain: 0.28 },
    thud:         { file: "novel/audio/sfx/thud.mp3",       gain: 0.30 },
    flash:        { file: "novel/audio/sfx/flash.mp3",      gain: 0.45 },
    brake:        { file: "novel/audio/sfx/brake.mp3",      gain: 0.36 },
    paper:        { file: "novel/audio/sfx/paper.mp3",      gain: 0.33 },
    "pencil-snap": { file: "novel/audio/sfx/pencil-snap.mp3", gain: 0.42 },
    "chair-scrape": { file: "novel/audio/sfx/chair-scrape.mp3", gain: 0.34 },
    tinnitus:      { file: "novel/audio/sfx/tinnitus.mp3",     gain: 0.30 }
  }
};
