"""Historical, event-matched Paris 2024 athletics comparisons."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .security import auth

router = APIRouter(prefix='/api/benchmarks')
RESULTS = 'https://worldathletics.org/competition/calendar-results/results/7153115'
MARKS = {
    ('men', 100): (9.79, 9.81, f'{RESULTS}?eventId=10229630'),
    ('women', 100): (10.72, 10.92, f'{RESULTS}?eventId=10229509&gender=W'),
    ('men', 1500): (207.65, 207.80, f'{RESULTS}?eventId=10229502&gender=M'),
    ('women', 1500): (231.29, 232.61, f'{RESULTS}?eventId=10229513'),
    ('men', 5000): (793.66, 795.13, f'{RESULTS}?eventId=10229609'),
    ('women', 5000): (868.56, 870.61, f'{RESULTS}?eventId=10229514&gender=W'),
}


def adult_athlete(user=Depends(auth)):
    if user['role'] != 'athlete':
        raise HTTPException(403, 'Benchmarks are available to adult athletes.')
    return user


class Comparison(BaseModel):
    category: Literal['men', 'women']
    metres: Literal[100, 1500, 5000]
    result_seconds: float = Field(gt=0, le=86400)
    mark: Literal['gold', 'bronze']


@router.get('')
def benchmarks(user=Depends(adult_athlete)):
    return [
        {'category': category, 'metres': distance, 'gold': gold, 'bronze': bronze, 'source': source}
        for (category, distance), (gold, bronze, source) in MARKS.items()
    ]


@router.post('/compare')
def compare(body: Comparison, user=Depends(adult_athlete)):
    gold, bronze, source = MARKS[body.category, body.metres]
    mark = gold if body.mark == 'gold' else bronze
    return {
        'reference_seconds': mark,
        'difference_seconds': round(body.result_seconds - mark, 2),
        'source': source,
    }
