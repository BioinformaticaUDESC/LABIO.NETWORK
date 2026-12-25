#ifndef VINA_PARALLEL_H
#define VINA_PARALLEL_H

#include <vector>

#include "common.h"

template<typename F, bool Sync = false>
struct parallel_for {
    parallel_for(const F* f, sz /*num_threads*/)
        : m_f(f) {}

    void run(sz size_) {
        for(sz i = 0; i < size_; ++i) {
            (*m_f)(i);
        }
    }

private:
    const F* m_f;
};

template<typename F, typename Container, typename Input, bool Sync = false>
struct parallel_iter {
    parallel_iter(const F* f, sz /*num_threads*/)
        : m_f(f) {}

    void run(Container& v) {
        for(sz i = 0; i < v.size(); ++i) {
            (*m_f)(v[i]);
        }
    }

private:
    const F* m_f;
};

#endif
