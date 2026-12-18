set -eo pipefail
cd "$(dirname "$0")"
mkdir -p ../video
python music.py
for variant in feed wide; do
 if [ "$variant" = feed ]; then size=1080x1350; name=LinkedIn; else size=1920x1080; name=Film; fi
 python spot.py "$variant" | ffmpeg -loglevel error -y -f rawvideo -pix_fmt rgb24 -s "$size" -framerate 30 -i - -i Score.wav -vf 'scale=out_color_matrix=bt709,format=yuv420p' -colorspace bt709 -color_trc bt709 -color_primaries bt709 -c:v libx264 -preset veryfast -crf 14 -threads 5 -c:a aac -b:a 256k -movflags +faststart "../video/PromptGuard-$name.mp4"
done
