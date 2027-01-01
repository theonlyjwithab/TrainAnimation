#!/bin/bash
cd /tmp/av; f=$1; shift
python3 -I -c "import sys;sys.path.insert(0,'/tmp/av');sys.argv=sys.argv[1:];exec(open('/tmp/av/$f').read())" $f "$@"
