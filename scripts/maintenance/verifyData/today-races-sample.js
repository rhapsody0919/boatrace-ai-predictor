/**
 * verify-grandprix-today.js の材料: 今日のレースの応答（/api/races/today＝RPC get_today_races）の本物の形。
 * e2e の録画（e2e/recordings/bodies/9e406ee0…。録画の本体は CI に無い）の先頭の会場から 10〜12R を切り出し、
 * 使わない欄（inCaution・volatility・turnPrediction・選手のモーター等）を外した。欄の名と値の型は録画のまま
 */
export const TODAY_RACES_SAMPLE = {
  success: true,
  scrapedAt: "2026-12-03T05:41:39.000697+00:00",
  data: [{
    place_cd: 2,
    place_name: "戸田",
    races: [
      {"raceNo": 10, "startTime": "14:52", "date": "2026-12-03", "placeCd": 2, "raceGrade": "ippan", "cancellationStatus": null, "seriesDay": 1, "isFinalDay": false, "raceTitle": "ステラアートカップ", "raceStage": "戸田特賞", "result": null, "racers": [{"waku": 1, "name": "梶野　　学志", "rank": "A2", "winRate": 5.63}, {"waku": 2, "name": "田中　　宏樹", "rank": "A2", "winRate": 5.3}, {"waku": 3, "name": "小黒　　竜吾", "rank": "B1", "winRate": 3.89}, {"waku": 4, "name": "吉川　　昭男", "rank": "A2", "winRate": 6.72}, {"waku": 5, "name": "富山　　弘幸", "rank": "B1", "winRate": 5.24}, {"waku": 6, "name": "田路　　朋史", "rank": "A2", "winRate": 6.15}]},
      {"raceNo": 11, "startTime": "15:23", "date": "2026-12-03", "placeCd": 2, "raceGrade": "ippan", "cancellationStatus": null, "seriesDay": 1, "isFinalDay": false, "raceTitle": "ステラアートカップ", "raceStage": "記者選抜戦", "result": null, "racers": [{"waku": 1, "name": "服部　　幸男", "rank": "A2", "winRate": 5.7}, {"waku": 2, "name": "石田　　勇斗", "rank": "B1", "winRate": 4.78}, {"waku": 3, "name": "寺島　　美里", "rank": "B1", "winRate": 5.39}, {"waku": 4, "name": "大崎　　　翔", "rank": "A2", "winRate": 5.41}, {"waku": 5, "name": "木下　　雄介", "rank": "A2", "winRate": 6.12}, {"waku": 6, "name": "丸岡　　正典", "rank": "A2", "winRate": 6.58}]},
      {"raceNo": 12, "startTime": "15:55", "date": "2026-12-03", "placeCd": 2, "raceGrade": "ippan", "cancellationStatus": null, "seriesDay": null, "isFinalDay": null, "raceTitle": "ステラアートカップ", "raceStage": "戸田選抜戦", "result": null, "racers": [{"waku": 1, "name": "島田　　賢人", "rank": "A1", "winRate": 6.59}, {"waku": 2, "name": "竹井　　貴史", "rank": "A1", "winRate": 7.13}, {"waku": 3, "name": "河村　　　了", "rank": "A1", "winRate": 6.51}, {"waku": 4, "name": "高田　ひかる", "rank": "A1", "winRate": 6}, {"waku": 5, "name": "赤坂　　俊輔", "rank": "A1", "winRate": 6.76}, {"waku": 6, "name": "石田　　貴洋", "rank": "A1", "winRate": 6.53}]},
    ],
  }],
};
