# 분석 엔진 정확도 검증 스크립트 (STEP 03)

정답은 엔진과 무관하게 만든 값입니다(생성 스크립트의 악보, mido, music21). 사용자 파일은 쓰지 않습니다.

```bash
python3 tools/make-analysis-fixtures.py /tmp/fx            # 기본 세트 (조정용) — numpy · mido · ffmpeg 필요
python3 tools/make-analysis-fixtures.py /tmp/fxh holdout   # 검증 세트 (조정에 쓰지 않음)
node tools/eval/evalA.mjs /tmp/fx                          # 오디오: BPM · 조성 · 박자 · 박/첫 박 F · 코드 정확도 · 변화 시점
node tools/eval/evalM.mjs /tmp/fx                          # MIDI: 템포/박자 변화 · 마디 · 음표 수 · 조성 · 마디별 코드 · 손
pip install music21 && python3 tools/eval/bach_ref.py /tmp/bach 60 40   # Bach 코랄 41~100번째 (퍼블릭 도메인)
node tools/eval/evalBach.mjs /tmp/bach                     # music21 조성 · 박 위 화음과 비교
```

실제 녹음 비교(librosa 예제 저장소의 CC 음원)는 저작권 표기 문제로 저장소에 음원 · 스크립트 결과를 넣지 않고 로컬에서만 실행했습니다.
