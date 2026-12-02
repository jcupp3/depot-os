// Import this first in a test file: it puts the stand-in DOM in place before React DOM loads.
import { installMiniDom } from './miniDom';
installMiniDom();
