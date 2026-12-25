#ifndef VINA_PARALLEL_PROGRESS_H
#define VINA_PARALLEL_PROGRESS_H

#include <functional>

#include "incrementable.h"

struct parallel_progress : public incrementable {
    parallel_progress(std::function<void(double)>* c = NULL)
        : callback(c), count(0), value(0) {}

    void init(unsigned long n) {
        count = n;
        value = 0;
    }

    void operator++() {
        ++value;

        if(callback && count > 0) {
            (*callback)(
                static_cast<double>(value) /
                static_cast<double>(count)
            );
        }
    }

    virtual ~parallel_progress() {}

private:
    std::function<void(double)>* callback;
    unsigned long count;
    unsigned long value;
};

#endif
