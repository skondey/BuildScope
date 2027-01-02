// Test setup: give UI tests more time to wait for the screen to update. The defaults (1 second) are tight
// on a busy machine, where many test workers and a browser compete for the CPU. Tests still fail when something is really wrong.
import { configure } from '@testing-library/dom';
configure({ asyncUtilTimeout: 4000 });