import { AiSpawnType, ModBuilderGameMode } from '@bf6mods/sdk';

export default defineBf6Config({
  outDir: 'dist',
  entrypoint: 'src/index.ts',
  name: 'Intel Hunt - Squad vs AI Army',
  description: '1-4 player squad vs 60 AI enemies. Collect 20 intel to win. Each intel has 500s timer.',
  scenes: [
    [MapId.Eastwoord, 'src/scenes/MP_Eastwood.spatial.json'],
  ],
  strings: 'src/strings.json',
  generateStrings: true,
  minify: true,
  outputArtifacts: true,
  id: 'intel-hunt-squad-vs-ai-army',
  game: {
    mutators: {
      // 2 teams: player team vs AI team
      MaxTeamCount: 2,
      
      // Max players per team: Team 0 = 4 players, Team 1 = 0 players (AI only)
      MaxPlayerCount_PerTeam: [[0, 1], [1, 0]],
      // Max AI per team: Team 0 = 3 friendly AI, Team 1 = 60 enemy AI
      AiMaxCount_PerTeam: [[0, 3], [1, 60]],
      // Static AI - fixed count, cannot be replaced by players (PvE mode)
      AiSpawnType: AiSpawnType.Static,
      // Custom game mode (logic handled by index.ts script)
      ModBuilder_GameMode: ModBuilderGameMode.Custom,
      // Game time limit: 60 minutes
      fPortalExperienceGameTime: 60,
      // Enable health regen for both teams
      SoldierHealthRegenAllowed_PerTeam: [[0, true], [1, true]],
      // Enable friendly identification so players can see teammates
      FriendlyIdentificationAllowed_PerTeam: [[0, true], [1, true]],
      // Enable squad revive for player team only
      SquadReviveAllowed_PerTeam: [[0, true], [1, false]],
      // Enable compass for navigation
      CompassAllowed_PerTeam: [[0, true], [1, true]],
      // Enable minimap for both teams
      MinimapAllowed_PerTeam: [[0, true], [1, true]],

      AI_SquadSpawnMode_PerTeam: [[0, 3], [1, 3]], // Team 0: No AI spawns, Team 1: Squad spawns
      SpawnBalancing_GamemodeStartTimer: 30, // 30s spawn balancing at game start
      bPortalRestrictedGameFeedback: true, // Enable restricted game feedback
      UseReducedFriendlyWorldIcon: true, // Use reduced friendly world icons
      CQ_iLobbyPlayerCountStartTimer: 10, // 10s lobby player count start timer
      SquadSize_PerTeam: [[0, 4], [1, 6]], // Team 0: 4 players per squad, Team 1: 6 AI per squad
      CapturePointScaleAllowed: true, // Allow capture point scaling
      Portal_GenerateNavMesh: true, // Enable nav mesh generation
      SpawnBalancing_GamemodePlayerCountRatio: 150, // 150% spawn balancing player count ratio
      SquadSpawnMode_PerTeam: [[0, 1], [1, 1]], // Team 0: No squad spawns, Team 1: Squad spawns
      AI_ProneAllowed_PerTeam: [[0, true], [1, true]], // Allow AI to prone for both teams
      AI_DamageMultiplier_PerTeam: [[0, 1.0], [1, 1.0]], // AI damage multiplier for both teams
      AI_ManDownExperienceType_PerTeam: [[0, 0], [1, 0]], // AI man down experience type for both teams
      BT_iLobbyPlayerCountStartTimer: 10,
      ScoreboardType: 2,

    },
    // Team composition: [teamIndex, { humanCapacity, aiCapacity, aiType }]
    // Team 0 (player team): up to 4 humans, 3 friendly AI
    // Team 1 (enemy team): 0 humans, 60 enemy AI
    teamComposition: [
      [1, { humanCapacity: 1, aiCapacity: 3, aiType: 1 }],
      [2, { humanCapacity: 0, aiCapacity: 60, aiType: 1 }],
    ],
    gameMode: 'ModBuilderCustom',
  },
})
