// Custom compilation bridge for the optimized AsyncTCP located in include/AsyncTCP.
// The include/** package copy is deliberately NOT installed via lib_deps: this
// bridge compiles the vendored source directly so the project never links two
// copies of AsyncTCP. Keep the relative path in sync with the vendored layout.
#include "../../../include/AsyncTCP/AsyncTCP.cpp"
